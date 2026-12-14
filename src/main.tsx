import { render } from "preact";
import "./styles.css";
import { App } from "./app";
import { init } from "./store";
import { register } from "./sw-client";
import { startSync } from "./sync";

render(<App />, document.getElementById("app")!);
void init().then(startSync);
void register().catch(() => {});
