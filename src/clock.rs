//! Real time, used for sessions and audit records only. Planning time comes
//! from the graph snapshot and never advances in the simulation.

use chrono::{DateTime, Duration, Utc};
use std::sync::{Arc, Mutex};

#[derive(Clone)]
pub enum Clock {
    System,
    Manual(Arc<Mutex<DateTime<Utc>>>),
}

impl Clock {
    pub fn manual(start: DateTime<Utc>) -> Clock {
        Clock::Manual(Arc::new(Mutex::new(start)))
    }
    pub fn now(&self) -> DateTime<Utc> {
        match self {
            Clock::System => Utc::now(),
            Clock::Manual(time) => *time.lock().expect("clock lock"),
        }
    }
    pub fn advance(&self, by: Duration) {
        if let Clock::Manual(time) = self {
            *time.lock().expect("clock lock") += by;
        }
    }
}

/// 128 random bits as lowercase hex, for epochs, sessions and CSRF tokens.
pub fn random_token() -> String {
    let mut bytes = [0u8; 16];
    getrandom::fill(&mut bytes).expect("operating system randomness");
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}
