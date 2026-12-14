/*
 * Decodifica um clipe MP4 (H.264) quadro a quadro com WebCodecs e devolve cada
 * quadro como JPEG. Os clipes têm um único keyframe: "voltar" um <video> é lento
 * demais para o scroll, então guardamos todos os quadros de antemão.
 * Mensagem de entrada: { key, url, width, height, quality, fps }
 * Saída: { key, i, blob } por quadro, depois { key, done, count } (ou { key, error }).
 */
importScripts("/intro/mp4box.all.min.js");

self.onmessage = async (e) => {
  const { key, url, width, height, quality, fps } = e.data;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error("HTTP " + res.status);
    const buf = await res.arrayBuffer();
    buf.fileStart = 0;

    const file = MP4Box.createFile();
    let track = null;
    const samples = [];
    await new Promise((resolve, reject) => {
      file.onError = reject;
      file.onReady = (info) => {
        track = info.videoTracks[0];
        if (!track) return reject(new Error("sem trilha de vídeo"));
        file.setExtractionOptions(track.id, null, { nbSamples: Infinity });
        file.start();
      };
      file.onSamples = (_id, _user, s) => {
        samples.push(...s);
        if (samples.length >= track.nb_samples) resolve();
      };
      file.appendBuffer(buf);
      file.flush();
    });

    // "description" do decodificador = conteúdo da caixa avcC (sem os 8 bytes de cabeçalho)
    let description;
    const trak = file.getTrackById(track.id);
    for (const entry of trak.mdia.minf.stbl.stsd.entries) {
      const box = entry.avcC || entry.hvcC || entry.vpcC || entry.av1C;
      if (box) {
        const stream = new DataStream(undefined, 0, DataStream.BIG_ENDIAN);
        box.write(stream);
        description = new Uint8Array(stream.buffer, 8);
        break;
      }
    }

    const jobs = [];
    const decoder = new VideoDecoder({
      output: (frame) => {
        const i = Math.round((frame.timestamp / 1e6) * fps);
        const canvas = new OffscreenCanvas(width, height);
        canvas.getContext("2d").drawImage(frame, 0, 0, width, height);
        frame.close();
        jobs.push(canvas.convertToBlob({ type: "image/jpeg", quality }).then((blob) => self.postMessage({ key, i, blob })));
      },
      error: (err) => self.postMessage({ key, error: String(err) }),
    });
    decoder.configure({ codec: track.codec, codedWidth: track.video.width, codedHeight: track.video.height, description });
    for (const s of samples) {
      decoder.decode(new EncodedVideoChunk({
        type: s.is_sync ? "key" : "delta",
        timestamp: (1e6 * s.cts) / s.timescale,
        duration: (1e6 * s.duration) / s.timescale,
        data: s.data,
      }));
    }
    await decoder.flush();
    await Promise.all(jobs);
    decoder.close();
    self.postMessage({ key, done: true, count: jobs.length });
  } catch (err) {
    self.postMessage({ key, error: String(err && err.message ? err.message : err) });
  }
};
