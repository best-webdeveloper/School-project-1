"use client";
import { CalendarClock } from "lucide-react";
import { TimetableBrowser } from "@/components/school/timetable-browser";

/** Every class's timetable — available to every signed-in role. */
export function TimetablesScreen() {
  return (
    <div className="op-acc-teal pb-6">
      <div className="mx-auto max-w-2xl px-4 py-6 space-y-4">
        <header className="op-rail px-2 op-rise">
          <div className="min-w-0">
            <p className="op-rail-sub">Every class · every period</p>
            <h1 className="font-bricolage font-extrabold mt-1" style={{ fontSize: "clamp(1.5rem,4.5vw,1.9rem)" }}>
              Class <span className="op-text-grad">Timetables</span>
            </h1>
            <p className="text-[11px] text-muted-foreground mt-1.5">Live from the director&apos;s desk</p>
          </div>
          <span className="op-gem">
            <CalendarClock className="h-5 w-5" strokeWidth={2} />
          </span>
        </header>
        <TimetableBrowser />
      </div>
    </div>
  );
}
