import { render } from "preact";
import "./styles.css";
import { App } from "./app";
import { init } from "./store";
import { register } from "./sw-client";

render(<App />, document.getElementById("app")!);
void init();
void register().catch(() => {});
