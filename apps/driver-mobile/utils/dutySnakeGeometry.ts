export const SNAKE_BORDER_TOP_GAP = 6;
export const SNAKE_BORDER_SIDE_INSET = 6;
export const SNAKE_BORDER_CORNER_RADIUS = 18;
export const SNAKE_BORDER_NAV_GAP = 6;
export const SNAKE_BORDER_FALLBACK_TAB_BAR_HEIGHT = 74;
export const SNAKE_BORDER_FALLBACK_BOTTOM_PADDING = 16;

export interface DutySnakeGeometry {
  width: number;
  height: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
  centerX: number;
  radius: number;
  path: string;
  perimeter: number;
}

export function computeDutyBorderBottomOffset({
  navClearanceHeight,
  bottomInset,
}: {
  navClearanceHeight: number;
  bottomInset: number;
}): number {
  const effectiveNavHeight =
    navClearanceHeight > 0
      ? navClearanceHeight
      : SNAKE_BORDER_FALLBACK_TAB_BAR_HEIGHT +
        Math.max(bottomInset, SNAKE_BORDER_FALLBACK_BOTTOM_PADDING);
  return effectiveNavHeight + SNAKE_BORDER_NAV_GAP;
}

export function buildDutySnakeGeometry(
  width: number,
  height: number,
  bottomOffset: number,
): DutySnakeGeometry | null {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }

  const left = SNAKE_BORDER_SIDE_INSET;
  const right = width - SNAKE_BORDER_SIDE_INSET;
  const top = SNAKE_BORDER_TOP_GAP;
  const bottom = height - Math.max(0, bottomOffset);

  const usableWidth = right - left;
  const usableHeight = bottom - top;
  if (usableWidth < 48 || usableHeight < 80) {
    return null;
  }

  const radius = Math.max(
    4,
    Math.min(SNAKE_BORDER_CORNER_RADIUS, usableWidth / 2 - 2, usableHeight / 2 - 2),
  );
  const centerX = width / 2;

  // Path order: START (bottom center) -> LEFT -> UP -> RIGHT -> DOWN -> LEFT -> END.
  // Explicit circular A arcs guarantee arc length equals (Math.PI * radius) / 2.
  const path = [
    `M ${centerX} ${bottom}`,
    `L ${left + radius} ${bottom}`,
    `A ${radius} ${radius} 0 0 1 ${left} ${bottom - radius}`,
    `L ${left} ${top + radius}`,
    `A ${radius} ${radius} 0 0 1 ${left + radius} ${top}`,
    `L ${right - radius} ${top}`,
    `A ${radius} ${radius} 0 0 1 ${right} ${top + radius}`,
    `L ${right} ${bottom - radius}`,
    `A ${radius} ${radius} 0 0 1 ${right - radius} ${bottom}`,
    `L ${centerX} ${bottom}`,
  ].join(' ');

  const bottomLeftRun = centerX - (left + radius);
  const bottomRightRun = right - radius - centerX;
  const topRun = right - radius - (left + radius);
  const verticalRun = bottom - radius - (top + radius);
  const circularCornersLength = 2 * Math.PI * radius;

  const perimeter =
    bottomLeftRun +
    verticalRun +
    topRun +
    verticalRun +
    bottomRightRun +
    circularCornersLength;

  return {
    width,
    height,
    left,
    top,
    right,
    bottom,
    centerX,
    radius,
    path,
    perimeter,
  };
}
