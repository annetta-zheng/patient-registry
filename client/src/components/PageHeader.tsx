import { Anchor, Group, Stack, Title } from "@mantine/core";
import { IconChevronLeft } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

interface PageHeaderProps {
  title: ReactNode;
  /** Shown beside the title but outside the heading, such as a status badge. */
  titleAside?: ReactNode;
  /** Where the "back" link above the title goes, and any router state it should carry. */
  back?: { to: string; label: string; state?: unknown };
  /** Buttons shown beside the title. */
  actions?: ReactNode;
}

export function PageHeader({ title, titleAside, back, actions }: PageHeaderProps) {
  return (
    <Stack gap={4} mb="lg">
      {back && (
        <Anchor
          component={Link}
          to={back.to}
          state={back.state}
          size="sm"
          c="dimmed"
          w="fit-content"
        >
          <Group gap={2} wrap="nowrap">
            <IconChevronLeft size={16} aria-hidden />
            {back.label}
          </Group>
        </Anchor>
      )}
      <Group justify="space-between" align="center">
        <Group gap="sm" align="center">
          <Title order={1} size="h2" className="long-text">
            {title}
          </Title>
          {titleAside}
        </Group>
        {actions && <Group gap="sm">{actions}</Group>}
      </Group>
    </Stack>
  );
}
