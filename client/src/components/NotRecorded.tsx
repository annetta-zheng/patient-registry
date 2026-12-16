import { Text, type TextProps } from "@mantine/core";
import type { ReactNode } from "react";

/** Stands in for a value the record does not have, so nothing on screen is blank or "null". */
export function NotRecorded({
  children = "Not recorded",
  ...textProps
}: TextProps & { children?: ReactNode }) {
  return (
    <Text span c="dimmed" {...textProps}>
      {children}
    </Text>
  );
}
