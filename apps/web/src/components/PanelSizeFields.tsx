import { useState } from 'react';
import type { Frame } from '../lib/api';
import { KNOWN_DIAGONALS } from '../lib/frameGeometry';
import { SWITCHBOT_DIAGONALS, resolutionForDiagonal } from '../lib/panels';
import { useI18n } from '../i18n';
import { Select } from './Select';
import { Field, cx, inputClass } from './ui';

type PanelFrame = Pick<Frame, 'kind' | 'width' | 'height' | 'diagonal' | 'diagonalSource' | 'resolutionReported'>;

/**
 * Screen size and resolution of a frame, as the user edits them. Each is fixed when it is detected
 * (the size from the panel part number, the resolution reported by the device); a SwitchBot's
 * resolution follows its size. Otherwise both are editable: picking a known size fills in that
 * panel's resolution, to adjust if this one differs.
 *
 * `prefill`: start the resolution from the size, for a Canvas just added (nothing typed to keep yet).
 */
export function usePanelSize(frame: PanelFrame, { prefill = false } = {}) {
  const switchbot = frame.kind === 'switchbot';
  const diagonals = switchbot ? SWITCHBOT_DIAGONALS : KNOWN_DIAGONALS;
  const sizeLocked = frame.diagonalSource === 'part';
  const known = frame.diagonal != null && diagonals.includes(frame.diagonal);
  // The size as it is (detected, chosen or guessed); '' = none known yet. A device that reports a
  // resolution matching no known panel (a browser window) starts on "Other…", to type its size.
  const unknownPanel = frame.diagonal == null && frame.resolutionReported && !switchbot;
  const [size, setSize] = useState(frame.diagonal == null ? (unknownPanel ? 'other' : '') : known ? String(frame.diagonal) : 'other');
  const [custom, setCustom] = useState(frame.diagonal == null || known ? '' : String(frame.diagonal));
  const diagonal = size === 'other' ? Number(custom) || null : size ? Number(size) : null;
  const editable = !frame.resolutionReported && !switchbot;
  const start = (prefill && editable && resolutionForDiagonal(frame.diagonal)) || { width: frame.width, height: frame.height };
  const [resW, setResW] = useState(String(start.width));
  const [resH, setResH] = useState(String(start.height));
  const pickSize = (v: string) => {
    setSize(v);
    const res = editable && v && v !== 'other' ? resolutionForDiagonal(Number(v)) : null;
    if (res) {
      setResW(String(res.width));
      setResH(String(res.height));
    }
  };
  const sizeChanged = switchbot && diagonal !== frame.diagonal;
  const resolution = editable
    ? { width: Number(resW) || frame.width, height: Number(resH) || frame.height }
    : (sizeChanged && resolutionForDiagonal(diagonal)) || { width: frame.width, height: frame.height };
  /** What to PATCH: the size and the resolution, each when it is the user's to set. */
  const payload = { ...(sizeLocked ? {} : { diagonal }), ...(editable ? { width: Number(resW), height: Number(resH) } : {}) };
  return { frame, switchbot, diagonals, sizeLocked, size, pickSize, custom, setCustom, diagonal, editable, resW, setResW, resH, setResH, resolution, payload };
}

export type PanelSize = ReturnType<typeof usePanelSize>;

const numberClass = cx(
  inputClass,
  'min-w-0 flex-1 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none disabled:cursor-not-allowed disabled:text-muted disabled:opacity-70',
);

/** The "Screen size" and "Resolution" fields, in the frame's settings and when adding a Canvas. */
export function PanelSizeFields({ panel }: { panel: PanelSize }) {
  const { t } = useI18n();
  const { frame, size } = panel;
  return (
    <>
      <Field
        group
        label={t('canvasSettings.frame_size')}
        hint={
          panel.sizeLocked
            ? t('canvasSettings.frame_size_detected')
            : size === '' || (size === 'other' && panel.custom === '')
              ? t('canvasSettings.frame_size_unknown')
              : frame.diagonalSource === 'guess' && panel.diagonal === frame.diagonal
                ? t('canvasSettings.frame_size_guessed')
                : undefined
        }
      >
        {/* Fixed when the panel part number gives it, like a resolution the device reports. */}
        <div className="flex gap-2">
          <Select
            aria-label={t('canvasSettings.frame_size')}
            value={size}
            onChange={panel.pickSize}
            disabled={panel.sizeLocked}
            placeholder={t('canvasSettings.frame_size_pick')}
            className="min-w-0 flex-1"
            options={[
              ...panel.diagonals.map((d) => ({ value: String(d), label: `${d}″` })),
              ...(panel.switchbot ? [] : [{ value: 'other', label: t('canvasSettings.frame_size_other') }]),
            ]}
          />
          {size === 'other' && (
            <div className="relative w-28 flex-none">
              <input
                type="number"
                step="0.1"
                min="4"
                max="60"
                inputMode="decimal"
                placeholder="13.3"
                aria-label={t('canvasSettings.frame_size')}
                className={cx(numberClass, 'pr-9')}
                disabled={panel.sizeLocked}
                value={panel.custom}
                onChange={(e) => panel.setCustom(e.target.value)}
              />
              <span aria-hidden className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-sm text-muted">
                ″
              </span>
            </div>
          )}
        </div>
      </Field>
      <Field
        group
        label={t('canvasSettings.resolution')}
        hint={frame.resolutionReported ? t('canvasSettings.resolution_detected') : panel.editable ? t('canvasSettings.resolution_editable') : undefined}
      >
        {/* Always two fields; locked when the device reports it or the size decides it (SwitchBot). */}
        <div className="flex items-center gap-2">
          <input
            type="number"
            min="100"
            max="4096"
            aria-label={t('canvasSettings.resolution_width')}
            className={numberClass}
            disabled={!panel.editable}
            value={panel.editable ? panel.resW : panel.resolution.width}
            onChange={(e) => panel.setResW(e.target.value)}
          />
          <span className="text-muted">×</span>
          <input
            type="number"
            min="100"
            max="4096"
            aria-label={t('canvasSettings.resolution_height')}
            className={numberClass}
            disabled={!panel.editable}
            value={panel.editable ? panel.resH : panel.resolution.height}
            onChange={(e) => panel.setResH(e.target.value)}
          />
        </div>
      </Field>
    </>
  );
}
