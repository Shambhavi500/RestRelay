use crate::domain::request::FieldError;
use crate::domain::review::Decline;
use crate::store::StoreError;
use axum::{
    Json,
    http::{HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
};
use serde_json::{Value, json};

#[derive(Debug)]
pub struct ApiError {
    status: StatusCode,
    code: &'static str,
    message: String,
    fields: Vec<FieldError>,
    latest: Option<Value>,
    retry_after: Option<u64>,
}

impl ApiError {
    pub fn new(status: StatusCode, code: &'static str, message: impl Into<String>) -> ApiError {
        ApiError {
            status,
            code,
            message: message.into(),
            fields: Vec::new(),
            latest: None,
            retry_after: None,
        }
    }
    pub fn bad_json() -> ApiError {
        ApiError::new(
            StatusCode::BAD_REQUEST,
            "bad_json",
            "This request isn’t valid JSON.",
        )
    }
    pub fn not_found(message: &str) -> ApiError {
        ApiError::new(StatusCode::NOT_FOUND, "not_found", message)
    }
    pub fn method_not_allowed() -> ApiError {
        ApiError::new(
            StatusCode::METHOD_NOT_ALLOWED,
            "method_not_allowed",
            "This address doesn’t accept that method.",
        )
    }
    pub fn signed_out() -> ApiError {
        ApiError::new(
            StatusCode::UNAUTHORIZED,
            "signed_out",
            "Sign in to continue.",
        )
    }
    pub fn forbidden() -> ApiError {
        ApiError::new(
            StatusCode::FORBIDDEN,
            "forbidden",
            "This request was refused.",
        )
    }
    pub fn too_many(seconds: u64) -> ApiError {
        let mut error = ApiError::new(
            StatusCode::TOO_MANY_REQUESTS,
            "too_many_attempts",
            "Too many attempts. Wait a minute, then try again.",
        );
        error.retry_after = Some(seconds);
        error
    }
    pub fn fields(fields: Vec<FieldError>) -> ApiError {
        let (code, message) = fields
            .first()
            .map_or(("invalid_fields", String::new()), |f| {
                (f.code, f.message.clone())
            });
        let code = if code == "before_out_end" {
            "overlapping_windows"
        } else {
            code
        };
        let mut error = ApiError::new(StatusCode::UNPROCESSABLE_ENTITY, code, message);
        error.fields = fields;
        error
    }
    fn conflict(code: &'static str, message: String, epoch: String, revision: u64) -> ApiError {
        let mut error = ApiError::new(StatusCode::CONFLICT, code, message);
        error.latest = Some(json!({"epoch": epoch, "revision": revision}));
        error
    }
}

impl From<StoreError> for ApiError {
    fn from(error: StoreError) -> ApiError {
        match error {
            StoreError::Conflict { epoch, revision } => ApiError::conflict(
                "stale_revision",
                "Another decision was recorded first. Compare the latest record and confirm again."
                    .into(),
                epoch,
                revision,
            ),
            StoreError::Declined {
                decline: Decline::Transition(from),
                epoch,
                revision,
            } => ApiError::conflict(
                "invalid_transition",
                format!(
                    "This decision isn’t available while the offer is {}.",
                    from.as_str()
                ),
                epoch,
                revision,
            ),
            StoreError::Declined {
                decline: Decline::Fields(fields),
                ..
            } => ApiError::fields(fields),
            StoreError::UnknownGraph => ApiError::not_found("This trip area isn’t available."),
            StoreError::UnknownStop => ApiError::not_found("This stop isn’t available."),
            StoreError::UnknownMessage => {
                ApiError::not_found("This message has already been dealt with.")
            }
            StoreError::InboxFull => ApiError::new(
                StatusCode::SERVICE_UNAVAILABLE,
                "inbox_full",
                "Too many messages are waiting. Try again later.",
            ),
            StoreError::Busy => ApiError::new(
                StatusCode::SERVICE_UNAVAILABLE,
                "busy",
                "The records are busy. Try again in a moment.",
            ),
            other => {
                tracing::error!(error = %other, "storage failure");
                ApiError::new(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "unexpected",
                    "Something went wrong on our side. Try again.",
                )
            }
        }
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let mut error = json!({
            "code": self.code,
            "message": self.message,
            "fields": self.fields,
        });
        if let Some(latest) = self.latest {
            error["latest"] = latest;
        }
        let mut response = (self.status, Json(json!({ "error": error }))).into_response();
        let headers = response.headers_mut();
        headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
        if let Some(seconds) = self.retry_after {
            headers.insert(header::RETRY_AFTER, HeaderValue::from(seconds));
        }
        response
    }
}
