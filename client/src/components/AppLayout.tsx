import { Anchor, AppShell, Badge, Container, Group, Text } from "@mantine/core";
import { IconClipboardHeart } from "@tabler/icons-react";
import { useEffect, useRef } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { ErrorBoundary } from "./ErrorBoundary";

/**
 * A single-page app does not reload on navigation, so a screen reader is not
 * told the page changed. Moving focus to the main region on each new page
 * makes it start reading there, as it would after a full page load.
 */
function useFocusMainOnNavigation(pathname: string) {
  const mainRef = useRef<HTMLElement>(null);
  const previousPath = useRef(pathname);

  useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    mainRef.current?.focus();
  }, [pathname]);

  return mainRef;
}

export function AppLayout() {
  const { pathname } = useLocation();
  const mainRef = useFocusMainOnNavigation(pathname);

  return (
    <AppShell header={{ height: 60 }} padding="md">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      <AppShell.Header>
        <Container size="lg" h="100%">
          <Group h="100%" justify="space-between" wrap="nowrap">
            <Anchor component={Link} to="/patients" underline="never" c="dark.8">
              <Group gap="xs" wrap="nowrap">
                {/* A plain outline mark, not a filled tile, so it does not read as a button. */}
                <IconClipboardHeart
                  size={28}
                  stroke={1.75}
                  color="var(--mantine-primary-color-filled)"
                  aria-hidden
                />
                <Text fw={700} fz="lg" style={{ whiteSpace: "nowrap" }}>
                  Patient Records
                </Text>
              </Group>
            </Anchor>
            <Badge variant="light" color="gray" size="lg" tt="none" fw={500}>
              Demo
              <Text span inherit visibleFrom="xs">
                {" "}
                with fictional data
              </Text>
            </Badge>
          </Group>
        </Container>
      </AppShell.Header>

      <AppShell.Main id="main-content" tabIndex={-1} ref={mainRef}>
        <Container size="lg" py="md">
          {/* A new address gets a new boundary, so leaving a failed page clears its message. */}
          <ErrorBoundary key={pathname}>
            <Outlet />
          </ErrorBoundary>
        </Container>
      </AppShell.Main>
    </AppShell>
  );
}
