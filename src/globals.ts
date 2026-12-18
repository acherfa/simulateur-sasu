// Expose React aux scripts historiques (engine.js, app.js) qui lisent window.React / window.ReactDOM.
import * as React from "react";
import * as ReactDOM from "react-dom/client";

(window as any).React = React;
(window as any).ReactDOM = ReactDOM;
