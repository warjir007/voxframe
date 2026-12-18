// Google Meet broadcast workspace and workflow guide (setup mode).
// Split from App.tsx (behaviour-preserving modularization); JSX moved verbatim,
// former App locals arrive as props.
import { Suspense } from 'react';
import { MeetPanel } from '../lazyPanels';

export interface MeetSectionProps {
  handleTogglePip: () => any;
  isLive: boolean;
  isPipActive: boolean;
}

export function MeetSection(props: MeetSectionProps) {
  const { handleTogglePip, isLive, isPipActive } = props;
  return (
    <section
      id="meet"
      className="mt-8 grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12"
    >
      <div className="lg:col-span-8">
        <Suspense fallback={null}>
          <MeetPanel
            isAvatarLive={isLive}
            onTogglePip={handleTogglePip}
            isPipActive={isPipActive}
          />
        </Suspense>
      </div>

      <div
        id="workflow"
        className="h-full rounded-xl border border-slate-200/90 bg-white p-6 lg:col-span-4"
      >
        <h2 className="text-base font-semibold text-slate-900">
          Broadcast in Google Meet
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          Present your animated human or animal avatar live in any meeting.
        </p>

        <ol className="mt-5 divide-y divide-slate-100 text-sm">
          <li className="pb-4">
            <div className="flex items-baseline gap-2.5">
              <span className="font-mono text-xs font-semibold tabular-nums text-blue-600">
                01
              </span>
              <h3 className="text-xs font-semibold text-slate-900">
                Calibrate &amp; Start Video
              </h3>
            </div>
            <p className="mt-1 pl-6 text-xs leading-relaxed text-slate-600">
              Verify mouth and jaw anchors under Cast &amp; Calibration, then click Start Video to run live blinking, breathing, and lip sync.
            </p>
          </li>
          <li className="py-4">
            <div className="flex items-baseline gap-2.5">
              <span className="font-mono text-xs font-semibold tabular-nums text-blue-600">
                02
              </span>
              <h3 className="text-xs font-semibold text-slate-900">
                Launch Your Meet Space
              </h3>
            </div>
            <p className="mt-1 pl-6 text-xs leading-relaxed text-slate-600">
              Sign in with Google, create a Google Meet room, and open the meeting link in a new browser tab.
            </p>
          </li>
          <li className="pt-4">
            <div className="flex items-baseline gap-2.5">
              <span className="font-mono text-xs font-semibold tabular-nums text-blue-600">
                03
              </span>
              <h3 className="text-xs font-semibold text-slate-900">
                Share or Pop Out Avatar
              </h3>
            </div>
            <p className="mt-1 pl-6 text-xs leading-relaxed text-slate-600">
              Click Pop Out to float your live avatar video window, or use Google Meet&apos;s Present Tab option to broadcast the stage directly.
            </p>
          </li>
        </ol>
      </div>
    </section>
  );
}
