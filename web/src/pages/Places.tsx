import { BenchPicture, PlacePicture } from "../art";
import { useDestinations } from "../destinations";
import { longDate, span, toMinutes } from "../format";
import { useRoute } from "../router";
import { useTrip } from "../trip";
import { Button, Heading, Page, Problem } from "../ui";

const DAY = { start: 9 * 60, end: 18 * 60 };
const along = (time: string) =>
  `${((toMinutes(time) - DAY.start) / (DAY.end - DAY.start)) * 100}%`;

export function Places() {
  const { destinations, error, refresh } = useDestinations();
  const { change } = useTrip();
  const { go } = useRoute();
  const date = destinations?.[0]?.date;
  return (
    <Page title="Places to sit" className="places">
      <Heading>Places to sit</Heading>
      <p className="lead">
        A person has checked each of these seats{date && ` for ${longDate(date)}`}. They are free,
        and you don’t need to buy anything.
      </p>
      {error && (
        <Problem>
          <p>
            <strong>{error}</strong>
          </p>
          {destinations && <p>This list may be out of date.</p>}
          <Button icon="again" onClick={() => void refresh()}>
            Try again
          </Button>
        </Problem>
      )}
      {!destinations && !error && <p role="status">Getting the list of seats…</p>}
      {destinations?.map((destination) => {
        const place = destination.to.label;
        return (
          <section key={destination.graph_id} aria-labelledby={destination.graph_id}>
            <h2 id={destination.graph_id}>On the way to the {place.toLowerCase()}</h2>
            {destination.seats.length === 0 ? (
              <div className="empty">
                <BenchPicture />
                <p>No shop has a checked seat on this walk today.</p>
              </div>
            ) : (
              <ul className="seat-list">
                {destination.seats.map((seat) => (
                  <li key={seat.stop}>
                    <PlacePicture label={seat.label} />
                    <div>
                      <h3>{seat.label}</h3>
                      <p className="hours">{span([seat.start, seat.end])}</p>
                      <div className="day" aria-hidden="true">
                        <div>
                          <span
                            style={{
                              left: along(seat.start),
                              right: `calc(100% - ${along(seat.end)})`,
                            }}
                          />
                        </div>
                        <p>
                          <span>9 am</span>
                          <span>Noon</span>
                          <span>3 pm</span>
                          <span>6 pm</span>
                        </p>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <Button
              icon="walk"
              onClick={() => {
                change({ where: destination.graph_id, skip: [], before: null });
                go("/trip/distance");
              }}
            >
              Plan a trip to the {place.toLowerCase()}
            </Button>
          </section>
        );
      })}
    </Page>
  );
}
