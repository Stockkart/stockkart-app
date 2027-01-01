import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { renderThemed, SCHEMES } from '../../test-support/render';
import { light } from '../theme';
import { QrCode, QR_QUIET } from './QrCode';
import { qrMatrix } from './qrMatrix';

describe('QrCode', () => {
  it.each(SCHEMES)('draws dark squares on white with a quiet edge in the %s theme', (scheme) => {
    renderThemed(
      <QrCode value="PAIR-123456" accessibilityLabel="Pairing code" testID="qr" />,
      scheme,
    );
    const box = screen.getByTestId('qr');
    expect(box.getAttribute('aria-label')).toBe('Pairing code');
    const svg = box.querySelector('svg');
    const squares = qrMatrix('PAIR-123456').length + QR_QUIET * 2;
    expect(svg?.getAttribute('viewBox')).toBe(`0 0 ${squares} ${squares}`);
    expect(svg?.querySelector('rect')?.getAttribute('fill')).toBe(light.color.bgElevated);
    const path = svg?.querySelector('path');
    expect(path?.getAttribute('fill')).toBe(light.color.textPrimary);
    expect(path?.getAttribute('d')?.startsWith(`M${QR_QUIET} ${QR_QUIET}h7`)).toBe(true);
  });
});
