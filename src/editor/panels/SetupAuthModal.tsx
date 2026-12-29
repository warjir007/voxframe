// Setup-mode unlock authentication modal.
// Split from App.tsx (behaviour-preserving modularization); JSX moved verbatim,
// former App locals arrive as props.
import { type Dispatch, type SetStateAction, type FormEvent } from 'react';
import { Shield, X } from 'lucide-react';

export interface SetupAuthModalProps {
  handleSubmitSetupAuth: (e: FormEvent) => any;
  setSetupAuthAnswer: Dispatch<SetStateAction<string>>;
  setSetupAuthError: Dispatch<SetStateAction<string | null>>;
  setShowSetupAuthModal: Dispatch<SetStateAction<boolean>>;
  setupAuthAnswer: string;
  setupAuthError: string | null;
}

export function SetupAuthModal(props: SetupAuthModalProps) {
  const {
    handleSubmitSetupAuth, setSetupAuthAnswer, setSetupAuthError, setShowSetupAuthModal,
    setupAuthAnswer, setupAuthError,
  } = props;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="setup-auth-title"
      onClick={() => setShowSetupAuthModal(false)}
    >
      <form
        onSubmit={handleSubmitSetupAuth}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            setShowSetupAuthModal(false);
          }
        }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Shield className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 id="setup-auth-title" className="text-sm font-semibold text-slate-900">
                Avatar Setup Verification
              </h2>
              <p className="text-xs text-slate-500">
                Answer the security question to unlock configuration
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowSetupAuthModal(false)}
            aria-label="Close verification dialog"
            className="flex h-11 w-11 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-2.5">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Security Question
            </span>
            <p className="mt-0.5 text-sm font-semibold text-slate-900">
              Where is my hometown?
            </p>
          </div>

          <div>
            <label
              htmlFor="setup-auth-answer"
              className="block text-xs font-medium text-slate-700"
            >
              Your Answer
            </label>
            <input
              id="setup-auth-answer"
              type="text"
              autoFocus
              autoComplete="off"
              value={setupAuthAnswer}
              onChange={(e) => {
                setSetupAuthAnswer(e.target.value);
                if (setupAuthError) setSetupAuthError(null);
              }}
              placeholder="Enter answer..."
              className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none ${
                setupAuthError
                  ? 'border-red-400 bg-red-50/40 focus:border-red-500'
                  : 'border-slate-300 bg-white focus:border-blue-500'
              }`}
            />
            {setupAuthError && (
              <p className="mt-1.5 text-xs font-medium text-red-600">{setupAuthError}</p>
            )}
          </div>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setShowSetupAuthModal(false)}
            className="min-h-[44px] sm:min-h-[36px] rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="min-h-[44px] sm:min-h-[36px] rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
          >
            Unlock Setup
          </button>
        </div>
      </form>
    </div>
  );
}

export default SetupAuthModal;
