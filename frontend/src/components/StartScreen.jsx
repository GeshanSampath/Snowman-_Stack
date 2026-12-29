import "@fontsource-variable/grandstander";
import "./StartScreen.css";

export default function StartScreen({ userDetails, onChange, onSubmit, error, status }) {
  const update = (field) => (e) => onChange({ ...userDetails, [field]: e.target.value });

  return (
    <main className="start">
      <div className="start__layout">
        <section className="start__intro">
          <h1 className="start__title">Snowman Builder</h1>
          <p className="start__lead">
            Ten pieces, two minutes. Build the snowman before time runs out.
          </p>
          <ul className="start__moves">
            <li>
              <img src="/hand-close.webp" alt="" />
              Pinch to pick up a piece
            </li>
            <li>
              <img src="/hand-open.webp" alt="" />
              Open your fingers to drop it
            </li>
          </ul>
          <p className="start__note">
            The game follows your hand through your camera, so allow access when your browser asks.
          </p>
        </section>

        <div className="start__snowman">
          <div className="start__head" aria-hidden="true">
            <img className="start__eyes" src="/eyes.webp" alt="" />
            <img className="start__mouth" src="/mouth.webp" alt="" />
            <img className="start__carrot" src="/carrot.webp" alt="" />
            <img className="start__hat" src="/hat.webp" alt="" />
          </div>

          <img className="start__scarf" src="/scarf.svg" alt="" />

          <img className="start__arm start__arm--left" src="/hand-left.webp" alt="" />
          <img className="start__arm start__arm--right" src="/hand-right.webp" alt="" />

          <form className="start__body" onSubmit={onSubmit}>
            <label htmlFor="player-name">Name</label>
            <input
              id="player-name"
              type="text"
              autoComplete="name"
              required
              maxLength={100}
              value={userDetails.name}
              onChange={update("name")}
            />

            <label htmlFor="player-phone">Phone number</label>
            <input
              id="player-phone"
              type="tel"
              autoComplete="tel"
              required
              maxLength={30}
              placeholder="07X XXX XXXX"
              value={userDetails.phone}
              onChange={update("phone")}
            />

            {error && <p className="start__error" role="alert">{error}</p>}

            {status === "waking" && (
              <p className="start__wait" role="status">
                Waking up the game server. This can take a minute.
              </p>
            )}

            <button type="submit" disabled={status !== "idle"}>
              {status === "idle" ? "Start game" : "Starting…"}
            </button>
            <p className="start__privacy">Your name and phone number are saved with your score.</p>
          </form>
        </div>
      </div>
    </main>
  );
}
