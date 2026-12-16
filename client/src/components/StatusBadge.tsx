import { Badge, type BadgeProps } from "@mantine/core";
import {
  IconCircleCheck,
  IconCircleMinus,
  IconClipboardList,
  IconMessageCircle,
  type Icon,
} from "@tabler/icons-react";
import type { PatientStatus } from "@patient-records/shared";

/**
 * Status is always written out and paired with its own icon. Colour only
 * reinforces it, so it still reads for colour-blind users and in greyscale.
 */
const STATUS_DISPLAY: Record<PatientStatus, { color: string; textColor?: string; icon: Icon }> = {
  Inquiry: {
    color: "blue",
    icon: IconMessageCircle,
  },
  Onboarding: {
    color: "grape",
    icon: IconClipboardList,
  },
  Active: {
    color: "green",
    // Mantine's green text on its light green falls short of 4.5:1, so use a darker green.
    textColor: "#1e6b2e",
    icon: IconCircleCheck,
  },
  Churned: {
    color: "gray",
    icon: IconCircleMinus,
  },
};

interface StatusBadgeProps extends BadgeProps {
  status: PatientStatus;
}

export function StatusBadge({ status, ...badgeProps }: StatusBadgeProps) {
  const { color, textColor, icon: StatusIcon } = STATUS_DISPLAY[status];

  return (
    <Badge
      color={color}
      c={textColor}
      variant="light"
      tt="none"
      fw={600}
      leftSection={<StatusIcon size={14} aria-hidden />}
      {...badgeProps}
    >
      {status}
    </Badge>
  );
}
