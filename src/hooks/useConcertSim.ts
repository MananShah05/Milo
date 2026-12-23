// Keeps the concert's simulated sales ticking on any page that shows its figures.
import { useEffect } from "react";

import { TICK_MS } from "@/sim/sales";
import { useApp } from "@/store";

let users = 0;
let timer: number | null = null;
export function useConcertSim() {
  useEffect(() => {
    useApp.getState().init();
    users += 1;
    if (timer === null) timer = window.setInterval(() => useApp.getState().tick(), TICK_MS);
    return () => {
      users -= 1;
      if (users === 0 && timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };
  }, []);
}
