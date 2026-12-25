export const simulatedDevices = [
  { serial: 'SIMULATED-ANDROID-01', state: 'device', model: 'Android giả lập A' },
  { serial: 'SIMULATED-ANDROID-02', state: 'device', model: 'Android giả lập B' },
];

export type SimulationEvent = { runId: string; serial: string; kind: string; message: string };

// Draw only local, fixed artwork: no external images, user input, or real device data.
export function simulatedScreenshot(serial: string): string {
  const index = simulatedDevices.findIndex(device => device.serial === serial);
  if (index < 0) throw new Error('Thiết bị mô phỏng không hợp lệ.');
  const canvas = document.createElement('canvas');
  canvas.width = 360;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không thể tạo ảnh mô phỏng trên trình duyệt này.');
  ctx.fillStyle = index === 0 ? '#eef0ff' : '#e8f7f5';
  ctx.fillRect(0, 0, 360, 640);
  ctx.fillStyle = index === 0 ? '#5147a7' : '#126a70';
  ctx.fillRect(0, 0, 360, 170);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('ẢNH MÔ PHỎNG · KHÔNG PHẢI ANDROID', 18, 38);
  ctx.font = 'bold 27px sans-serif';
  ctx.fillText(index === 0 ? 'Thiết bị giả lập A' : 'Thiết bị giả lập B', 24, 100);
  ctx.font = '16px sans-serif';
  ctx.fillText('Dữ liệu minh họa cục bộ', 24, 130);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(24, 198, 312, 166);
  ctx.fillStyle = '#27324b';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('Màn hình minh họa', 44, 238);
  ctx.font = '16px sans-serif';
  ctx.fillText('Không kết nối thiết bị thật', 44, 275);
  ctx.fillText('Không sử dụng Claude', 44, 302);
  ctx.fillStyle = index === 0 ? '#dedbff' : '#c8eeea';
  ctx.fillRect(44, 325, 210, 12);
  ctx.fillStyle = '#66738d';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText('SIMULATION ONLY', 102, 590);
  return canvas.toDataURL('image/png');
}

// Each stage runs for every device at the same scheduled time; cancellation
// clears every pending callback rather than manufacturing a completion event.
export function scheduleSimulation(runId: string, serials: readonly string[], emit: (event: SimulationEvent) => void): () => void {
  const stages = [
    { delay: 500, kind: 'progress', message: 'Bước mô phỏng 1/3: Chuẩn bị kịch bản minh họa.' },
    { delay: 1500, kind: 'progress', message: 'Bước mô phỏng 2/3: Minh họa thao tác trên màn hình giả.' },
    { delay: 2500, kind: 'progress', message: 'Bước mô phỏng 3/3: Tổng hợp tiến trình minh họa.' },
    { delay: 3500, kind: 'completed', message: 'Mô phỏng hoàn tất (không phải kết quả test thực tế)' },
  ];
  let cancelled = false;
  const timers = stages.map(stage => setTimeout(() => {
    if (cancelled) return;
    for (const serial of serials) {
      if (cancelled) break;
      emit({ runId, serial, kind: stage.kind, message: stage.message });
    }
  }, stage.delay));
  return () => {
    cancelled = true;
    timers.forEach(clearTimeout);
  };
}