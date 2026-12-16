import { createTheme, type CSSVariablesResolver } from "@mantine/core";

export const theme = createTheme({
  primaryColor: "cyan",
  // Shade 9 gives white-on-primary buttons and primary-coloured links a 5.6:1 contrast ratio.
  primaryShade: 9,
  defaultRadius: "md",
  headings: { fontWeight: "650" },
  components: {
    // Keep dropdowns inside the page's <main> landmark instead of a portal at the end of <body>.
    Select: { defaultProps: { comboboxProps: { withinPortal: false } } },
    DateInput: { defaultProps: { popoverProps: { withinPortal: false } } },
  },
});

/**
 * Mantine's default secondary, placeholder and error text colours fall short
 * of the WCAG AA contrast ratio of 4.5:1 on a white background. These darker
 * values pass it.
 */
export const cssVariablesResolver: CSSVariablesResolver = (mantineTheme) => ({
  variables: {},
  light: {
    "--mantine-color-dimmed": mantineTheme.colors.gray[7],
    "--mantine-color-placeholder": "#6b7280",
    "--mantine-color-error": mantineTheme.colors.red[9],
  },
  dark: {},
});
