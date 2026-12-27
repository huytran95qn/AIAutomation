import { useEffect, useState, type RefObject } from 'react';
import { AndroidDevicesUseCase } from '../application/useCases/AndroidDevicesUseCase';
import type { MirrorBounds } from '../types/android';
import { useRefInstance } from './useRefInstance';

export type MirrorState =
  | { status: 'off' | 'connecting' | 'live' }
  | { status: 'error'; message: string };

let lastMirrorId = 0;

/** Vùng của phần tử tính theo pixel vật lý, kèm phần còn nhìn thấy sau khi cuộn. */
function measure(element: HTMLElement): MirrorBounds {
  const scale = window.devicePixelRatio;
  const rect = element.getBoundingClientRect();
  let { left, top, right, bottom } = rect;
  left = Math.max(left, 0);
  top = Math.max(top, 0);
  right = Math.min(right, window.innerWidth);
  bottom = Math.min(bottom, window.innerHeight);
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const style = getComputedStyle(parent);
    if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
    const box = parent.getBoundingClientRect();
    // Khung điện thoại bo góc tự cắt theo radius, không phải vùng cuộn.
    if (style.overflowY === 'hidden') continue;
    left = Math.max(left, box.left);
    top = Math.max(top, box.top);
    right = Math.min(right, box.right);
    bottom = Math.min(bottom, box.bottom);
  }
  const x = Math.round(rect.left * scale);
  const y = Math.round(rect.top * scale);
  return {
    x,
    y,
    width: Math.round(rect.width * scale),
    height: Math.round(rect.height * scale),
    clipLeft: Math.round(left * scale) - x,
    clipTop: Math.round(top * scale) - y,
    clipRight: Math.round(right * scale) - x,
    clipBottom: Math.round(bottom * scale) - y,
    // Scales with the frame so small frames stay rounded correctly.
    radius: Math.round(rect.width * 0.1 * scale),
  };
}

/** Giữ một cửa sổ scrcpy nằm đúng trên phần tử `area` trong suốt thời gian bật. */
export function useEmbeddedScreen(serial: string, enabled: boolean, area: RefObject<HTMLElement>, attempt = 0): MirrorState {
  const useCase = useRefInstance(AndroidDevicesUseCase);
  const [state, setState] = useState<MirrorState>({ status: 'off' });

  useEffect(() => {
    const element = area.current;
    if (!enabled || !serial || !element || !useCase.isAvailable()) {
      setState({ status: 'off' });
      return;
    }
    const id = lastMirrorId = Math.max(Date.now(), lastMirrorId + 1);
    let closed = false;
    let frame = 0;
    let bounds = measure(element);
    let sent = JSON.stringify(bounds);
    setState({ status: 'connecting' });

    function close() {
      if (closed) return;
      closed = true;
      cancelAnimationFrame(frame);
      void useCase.stopMirror(id).catch(() => {});
    }

    function fail(error: unknown) {
      if (closed) return;
      close();
      setState({ status: 'error', message: error instanceof Error ? error.message : String(error) });
    }

    // Cuộn, đổi cỡ cửa sổ hay đổi bố cục đều làm khung dịch chuyển, nên đo theo từng khung hình.
    function follow() {
      bounds = measure(element!);
      const next = JSON.stringify(bounds);
      if (next !== sent) {
        sent = next;
        void useCase.resizeMirror(id, bounds).catch(fail);
      }
      frame = requestAnimationFrame(follow);
    }

    useCase.startMirror(serial, id, bounds, error => {
      if (closed) return;
      if (error === null) setState({ status: 'live' });
      else fail(error);
    }).catch(fail);
    frame = requestAnimationFrame(follow);

    return close;
  }, [serial, enabled, attempt]);

  return state;
}
