"use client";
// Makes the phone/browser "back" close a sheet instead of leaving the page.
// Mount it inside the sheet component (which is only rendered while open).
// Sheets can be nested (the barcode scanner opens over a form): only the topmost one reacts to
// "back", and the "back" a sheet triggers itself when it is closed from the screen is ignored.
import { useEffect, useRef } from "react";

type Entry = { close: () => void };
const stack: Entry[] = [];
let ignore = 0;     // popstate events we caused ourselves
let listening = false;

function onPop() {
  if (ignore > 0) { ignore--; return; }
  stack.pop()?.close();
}

export function useBackClose(onClose: () => void) {
  const ref = useRef(onClose);
  ref.current = onClose;
  useEffect(() => {
    const entry: Entry = { close: () => ref.current() };
    let pushed = false;
    // deferred so React strict mode's mount/unmount/mount in dev doesn't leave stray entries
    const t = setTimeout(() => {
      history.pushState({ sheet: true }, "");
      stack.push(entry);
      pushed = true;
      if (!listening) { window.addEventListener("popstate", onPop); listening = true; }
    }, 0);
    return () => {
      clearTimeout(t);
      const i = stack.indexOf(entry);
      if (pushed && i >= 0) {   // closed from the screen, not with "back": remove our history entry
        stack.splice(i, 1);
        ignore++;
        history.back();
      }
    };
  }, []);
}
