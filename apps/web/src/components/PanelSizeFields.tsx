import { useState } from 'react';
import type { Frame } from '../lib/api';
import { KNOWN_DIAGONALS } from '../lib/frameGeometry';
import { SWITCHBOT_DIAGONALS, resolutionForDiagonal } from '../lib/panels';
import { useI18n } from '../i18n';
import { Select } from './Select';
import { Field, cx, inputClass } from './ui';

type PanelFrame = Pick<Frame, 'kind' | 'width' | 'height' | 'diagonal' | 'diagonalInferred' | 'resolutionReported'>;

/**
 * Screen size and resolution of a frame, as the user edits them. The device's own resolution when
 * it reports it, and a SwitchBot's follows its size. Otherwise it is editable: picking a known size
 * fills in that panel's resolution, to adjust if this one differs.
 */
export function usePanelSize(frame: PanelFrame) {
  const switchbot = frame.kind === 'switchbot';
  const diagonals = switchbot ? SWITCHBOT_DIAGONALS : KNOWN_DIAGONALS;
  const known = frame.diagonal != null && diagonals.includes(frame.diagonal);
  // '' = automatic (from the model / resolution).
  const [size, setSize] = useState(frame.diagonalInferred ? '' : known ? String(frame.diagonal) : 'other');
  const [custom, setCustom] = useState(frame.diagonalInferred || known ? '' : String(frame.diagonal));
  const diagonal = size === 'other' ? Number(custom) || null : size ? Number(size) : null;
  const editable = !frame.resolutionReported && !switchbot;
  const [resW, setResW] = useState(String(frame.width));
  const [resH, setResH] = useState(String(frame.height));
  const pickSize = (v: string) => {
    setSize(v);
    const res = editable && v && v !== 'other' ? resolutionForDiagonal(Number(v)) : null;
    if (res) {
      setResW(String(res.width));
      setResH(String(res.height));
    }
  };
  const sizeChanged = switchbot && diagonal !== (frame.diagonalInferred ? null : frame.diagonal);
  const resolution = editable
    ? { width: Number(resW) || frame.width, height: Number(resH) || frame.height }
    : (sizeChanged && resolutionForDiagonal(diagonal)) || { width: frame.width, height: frame.height };
  /** What to PATCH: the size, plus the resolution when it is the user's to set. */
  const payload = { diagonal, ...(editable ? { width: Number(resW), height: Number(resH) } : {}) };
  return { frame, switchbot, diagonals, size, pickSize, custom, setCustom, diagonal, editable, resW, setResW, resH, setResH, resolution, payload };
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
          size !== '' || !frame.diagonalInferred
            ? undefined
            : frame.diagonal != null
              ? t('canvasSettings.frame_size_detected', { size: frame.diagonal })
              : t('canvasSettings.frame_size_unknown')
        }
      >
        <div className="flex gap-2">
          <Select
            aria-label={t('canvasSettings.frame_size')}
            value={size}
            onChange={panel.pickSize}
            options={[
              { value: '', label: t('canvasSettings.frame_size_auto') },
              ...panel.diagonals.map((d) => ({ value: String(d), label: `${d}″` })),
              ...(panel.switchbot ? [] : [{ value: 'other', label: t('canvasSettings.frame_size_other') }]),
            ]}
          />
          {size === 'other' && (
            <input type="number" step="0.1" min="4" max="60" className={cx(inputClass, 'w-28')} value={panel.custom} onChange={(e) => panel.setCustom(e.target.value)} />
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
