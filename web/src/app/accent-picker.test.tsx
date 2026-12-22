import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useAccentStore } from '../lib/accent';
import { AccentPicker } from './accent-picker';

afterEach(() => {
  cleanup();
  useAccentStore.getState().setAccent('yellow');
});

describe('AccentPicker', () => {
  it('changes the accent and the logo', () => {
    const { container } = render(<AccentPicker />);
    const logo = () => container.querySelector('img')?.getAttribute('src');
    expect(logo()).toBe('/icon.svg');

    fireEvent.click(screen.getByRole('radio', { name: 'Morado' }));

    expect(useAccentStore.getState().accent).toBe('purple');
    expect(logo()).toBe('/icon-purple.svg');
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Morado' }).checked).toBe(true);
  });
});
