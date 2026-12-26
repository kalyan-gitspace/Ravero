import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDutySnakeGeometry,
  computeDutyBorderBottomOffset,
  SNAKE_BORDER_CORNER_RADIUS,
  SNAKE_BORDER_SIDE_INSET,
  SNAKE_BORDER_TOP_GAP,
} from '../utils/dutySnakeGeometry.ts';

test('returns null when layout dimensions are zero or too small', () => {
  assert.equal(buildDutySnakeGeometry(0, 0, 96), null);
  assert.equal(buildDutySnakeGeometry(390, 0, 96), null);
  assert.equal(buildDutySnakeGeometry(390, 120, 96), null);
});

test('computes bottom offset from measured navbar height plus clearance gap', () => {
  assert.equal(
    computeDutyBorderBottomOffset({ navClearanceHeight: 92, bottomInset: 0 }),
    98,
  );
  assert.equal(
    computeDutyBorderBottomOffset({ navClearanceHeight: 112, bottomInset: 34 }),
    118,
  );
  // Fallback before first layout measurement accounts for safe area inset.
  assert.equal(
    computeDutyBorderBottomOffset({ navClearanceHeight: 0, bottomInset: 24 }),
    104,
  );
});

test('path follows START (bottom-center) -> LEFT -> UP -> RIGHT -> DOWN -> LEFT -> END with exact circular arcs', () => {
  const width = 390;
  const height = 750;
  const bottomOffset = 98;
  const geometry = buildDutySnakeGeometry(width, height, bottomOffset);
  assert.ok(geometry);

  const r = SNAKE_BORDER_CORNER_RADIUS;
  const left = SNAKE_BORDER_SIDE_INSET;
  const right = width - SNAKE_BORDER_SIDE_INSET;
  const top = SNAKE_BORDER_TOP_GAP;
  const bottom = height - bottomOffset;
  const centerX = width / 2;

  assert.equal(geometry.centerX, 195);
  assert.equal(geometry.top, 6);
  assert.equal(geometry.bottom, 652);

  const expectedCommands = [
    `M ${centerX} ${bottom}`,
    `L ${left + r} ${bottom}`,
    `A ${r} ${r} 0 0 1 ${left} ${bottom - r}`,
    `L ${left} ${top + r}`,
    `A ${r} ${r} 0 0 1 ${left + r} ${top}`,
    `L ${right - r} ${top}`,
    `A ${r} ${r} 0 0 1 ${right} ${top + r}`,
    `L ${right} ${bottom - r}`,
    `A ${r} ${r} 0 0 1 ${right - r} ${bottom}`,
    `L ${centerX} ${bottom}`,
  ];
  assert.equal(geometry.path, expectedCommands.join(' '));

  const expectedPerimeter =
    2 * (right - left - 2 * r) +
    2 * (bottom - top - 2 * r) +
    2 * Math.PI * r;
  assert.ok(Math.abs(geometry.perimeter - expectedPerimeter) < 1e-6);
});

test('adapts across 360, 390, and 430 widths without touching top earnings pill or bottom nav bar', () => {
  for (const width of [360, 390, 430]) {
    const height = 750;
    const navHeight = 92;
    const bottomOffset = computeDutyBorderBottomOffset({
      navClearanceHeight: navHeight,
      bottomInset: 0,
    });
    const geometry = buildDutySnakeGeometry(width, height, bottomOffset);
    assert.ok(geometry);
    assert.ok(geometry.top > 0 && geometry.top < 12, 'top passes between header and earnings pill');
    assert.ok(geometry.left > 0 && geometry.right < width, 'horizontal edges remain unclipped');
    assert.ok(
      geometry.bottom < height - navHeight,
      'bottom edge remains strictly above bottom navbar',
    );
  }
});
