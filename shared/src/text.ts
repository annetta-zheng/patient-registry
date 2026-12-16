/** Trims the ends and turns each run of spaces, tabs or line breaks inside into one space. */
export const collapseSpaces = (value: string) => value.trim().replace(/\s+/g, " ");
