import { useState } from "react";

/**
 * Lets an async function stop and wait for the provider. `ask` opens a dialog
 * by setting `question`, and resolves when the dialog calls `answer`, which
 * also closes it. `question` is null while there is nothing to ask.
 */
export function useDialogAnswer<Question, Answer>() {
  const [pending, setPending] = useState<{
    question: Question;
    resolve: (answer: Answer) => void;
  } | null>(null);

  return {
    question: pending?.question ?? null,
    ask: (question: Question) =>
      new Promise<Answer>((resolve) => setPending({ question, resolve })),
    answer: (answer: Answer) => {
      setPending(null);
      pending?.resolve(answer);
    },
  };
}
