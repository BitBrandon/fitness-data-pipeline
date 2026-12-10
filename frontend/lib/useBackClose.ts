"use client";
// Makes the phone/browser "back" close a sheet instead of leaving the page.
// Mount it inside the sheet component (which is only rendered while open).
import { useEffect, useRef } from "react";

export function useBackClose(onClose: () => void) {
  const ref = useRef(onClose);
  ref.current = onClose;
  useEffect(() => {
    let pushed = false, popped = false;
    // deferred so React strict mode's mount/unmount/mount in dev doesn't leave stray entries
    const t = setTimeout(() => {
      history.pushState({ sheet: true }, "");
      pushed = true;
    }, 0);
    const onPop = () => { popped = true; ref.current(); };
    window.addEventListener("popstate", onPop);
    return () => {
      clearTimeout(t);
      window.removeEventListener("popstate", onPop);
      if (pushed && !popped) history.back();
    };
  }, []);
}
