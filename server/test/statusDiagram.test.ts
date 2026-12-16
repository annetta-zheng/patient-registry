import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import {
  decideStatusChange,
  DEFAULT_PATIENT_STATUS,
  DELETABLE_STATUSES,
  PATIENT_STATUSES,
} from "@patient-records/shared";

it("draws the table of allowed status changes in the README", () => {
  const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
  const diagram = /```mermaid\n(stateDiagram-v2[\s\S]*?)```/.exec(readme)?.[1] ?? "";
  const arrows = [...diagram.matchAll(/^ *(\S+) --> ([^\s:]+)/gm)].map(
    ([, from, to]) => `${from} --> ${to}`,
  );

  const moves = PATIENT_STATUSES.flatMap((from) =>
    PATIENT_STATUSES.filter((to) => from !== to && decideStatusChange(from, to).allowed).map(
      (to) => `${from} --> ${to}`,
    ),
  );
  const expected = [
    `[*] --> ${DEFAULT_PATIENT_STATUS}`,
    ...moves,
    ...DELETABLE_STATUSES.map((status) => `${status} --> [*]`),
  ];
  expect(arrows.sort()).toEqual(expected.sort());
});
