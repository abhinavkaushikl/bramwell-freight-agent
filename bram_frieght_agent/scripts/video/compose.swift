// Builds the Bramwell login loop from licensed stock clips with AVFoundation only (no ffmpeg).
// Output documented in apps/web/src/assets/videos/README.md (licence, storyline, rebuild).
// usage: compose <srcDir> <out.mp4> <width> <height> <bitrate> <h264|hevc>
import AVFoundation
import CoreImage

let a = CommandLine.arguments
let srcDir = a[1], outPath = a[2]
let W = Int(a[3])!, H = Int(a[4])!, bitrate = Int(a[5])!, codec = a[6]
let size = CGSize(width: W, height: H)

// (clip id, start s, duration s, push-in end scale) – storyline order; the last entry re-enters scene 1 for the loop seam.
struct Seg { let id: String; let start: Double; let dur: Double; let zoom: CGFloat }
let XF = 1.2 // crossfade seconds
let segs: [Seg] = [
  Seg(id: "52428", start: 2.7, dur: 6.4, zoom: 1.06),   // 1 mountain highway, trucks on a cut through the range
  Seg(id: "44284", start: 0.2, dur: 6.0, zoom: 1.05),   // 2 forest highway, semi-trucks along a tree-lined corridor
  Seg(id: "52447", start: 1.5, dur: 6.0, zoom: 1.06),   // 3 convoy along a winding valley road
  Seg(id: "100338", start: 13.0, dur: 7.0, zoom: 1.04), // 4 container truck crossing a tall viaduct
  Seg(id: "50262", start: 3.0, dur: 6.4, zoom: 1.07),   // 5 golden-hour highway to the horizon
  Seg(id: "52428", start: 2.7, dur: XF, zoom: 1.0 + 0.06 * CGFloat(XF / 6.4)),    // 6 return: fades into the frames the loop opens on
]

var keepAlive: [AVAsset] = [] // tracks only weakly reference their asset
func load(_ id: String) async throws -> (AVAssetTrack, Double) {
  let asset = AVURLAsset(url: URL(fileURLWithPath: "\(srcDir)/\(id).mp4"))
  keepAlive.append(asset)
  let t = try await asset.loadTracks(withMediaType: .video).first!
  let d = try await asset.load(.duration).seconds
  return (t, d)
}
func cm(_ s: Double) -> CMTime { CMTime(seconds: s, preferredTimescale: 2400) }
func fit(_ natural: CGSize, scale: CGFloat) -> CGAffineTransform {
  // cover the output frame, centred, then scale about the centre
  let base = max(size.width / natural.width, size.height / natural.height) * scale
  let tx = (size.width - natural.width * base) / 2, ty = (size.height - natural.height * base) / 2
  return CGAffineTransform(a: base, b: 0, c: 0, d: base, tx: tx, ty: ty)
}

let sem = DispatchSemaphore(value: 0)
Task {
  do {
    let comp = AVMutableComposition()
    let tracks = [comp.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid)!,
                  comp.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid)!]
    var layerInstrs: [AVMutableVideoCompositionLayerInstruction] = tracks.map { AVMutableVideoCompositionLayerInstruction(assetTrack: $0) }
    var cursor = 0.0
    var placed: [(start: Double, dur: Double)] = []
    for (i, s) in segs.enumerated() {
      let (src, d) = try await load(s.id)
      precondition(s.start + s.dur <= d, "segment past clip end: \(s.id)")
      let natural = try await src.load(.naturalSize)
      let track = tracks[i % 2]
      // the opening segment starts XF late so the loop seam (segment 6) lands exactly where playback resumes
      let srcStart = i == 0 ? s.start + XF : s.start
      let dur = i == 0 ? s.dur - XF : s.dur
      try track.insertTimeRange(CMTimeRange(start: cm(srcStart), duration: cm(dur)), of: src, at: cm(cursor))
      let li = layerInstrs[i % 2]
      let z0: CGFloat = i == 0 ? 1.0 + (s.zoom - 1.0) * CGFloat(XF / s.dur) : 1.0
      li.setTransformRamp(fromStart: fit(natural, scale: z0), toEnd: fit(natural, scale: s.zoom), timeRange: CMTimeRange(start: cm(cursor), duration: cm(dur)))
      if i > 0 { li.setOpacityRamp(fromStartOpacity: 0, toEndOpacity: 1, timeRange: CMTimeRange(start: cm(cursor), duration: cm(XF))) }
      li.setOpacity(1, at: cm(cursor + (i > 0 ? XF : 0)))
      li.setOpacity(0, at: cm(cursor + dur))
      placed.append((cursor, dur))
      cursor += dur - XF
    }
    let total = placed.last!.start + placed.last!.dur
    // one instruction per span; the incoming track is on top during each crossfade
    var instrs: [AVMutableVideoCompositionInstruction] = []
    var t = 0.0
    for i in 0..<placed.count {
      let end = i + 1 < placed.count ? placed[i + 1].start : total
      if end > t {
        let ins = AVMutableVideoCompositionInstruction()
        ins.timeRange = CMTimeRange(start: cm(t), end: cm(end))
        ins.layerInstructions = [layerInstrs[i % 2]]
        instrs.append(ins); t = end
      }
      if i + 1 < placed.count {
        let xEnd = placed[i + 1].start + XF
        let ins = AVMutableVideoCompositionInstruction()
        ins.timeRange = CMTimeRange(start: cm(t), end: cm(xEnd))
        ins.layerInstructions = [layerInstrs[(i + 1) % 2], layerInstrs[i % 2]]
        instrs.append(ins); t = xEnd
      }
    }
    // The return segment is only the crossfade, so the output ends where segment 6's fade completes.
    let outEnd = placed.last!.start + XF
    instrs = instrs.filter { $0.timeRange.start.seconds < outEnd - 0.001 }
    if let last = instrs.last { last.timeRange = CMTimeRange(start: last.timeRange.start, end: cm(outEnd)) }
    _ = layerInstrs

    let vc = AVMutableVideoComposition()
    vc.renderSize = size
    vc.frameDuration = CMTime(value: 1001, timescale: 24000)
    vc.instructions = instrs

    let reader = try AVAssetReader(asset: comp)
    reader.timeRange = CMTimeRange(start: .zero, end: cm(outEnd))
    let out = AVAssetReaderVideoCompositionOutput(videoTracks: tracks, videoSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA])
    out.videoComposition = vc
    reader.add(out)

    try? FileManager.default.removeItem(atPath: outPath)
    let writer = try AVAssetWriter(outputURL: URL(fileURLWithPath: outPath), fileType: .mp4)
    writer.shouldOptimizeForNetworkUse = true // moov atom first: playback starts before the download finishes
    var props: [String: Any] = [AVVideoAverageBitRateKey: bitrate, AVVideoExpectedSourceFrameRateKey: 24, AVVideoMaxKeyFrameIntervalKey: 48]
    if codec == "h264" { props[AVVideoProfileLevelKey] = AVVideoProfileLevelH264HighAutoLevel; props[AVVideoH264EntropyModeKey] = AVVideoH264EntropyModeCABAC }
    let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
      AVVideoCodecKey: codec == "hevc" ? AVVideoCodecType.hevc : AVVideoCodecType.h264,
      AVVideoWidthKey: W, AVVideoHeightKey: H, AVVideoCompressionPropertiesKey: props,
    ])
    input.expectsMediaDataInRealTime = false
    writer.add(input)
    reader.startReading(); writer.startWriting(); writer.startSession(atSourceTime: .zero)
    let q = DispatchQueue(label: "w")
    input.requestMediaDataWhenReady(on: q) {
      while input.isReadyForMoreMediaData {
        if let sb = out.copyNextSampleBuffer() { input.append(sb) } else {
          input.markAsFinished()
          writer.finishWriting {
            print("wrote \(outPath) \(String(format: "%.2f", outEnd))s status=\(writer.status.rawValue) err=\(String(describing: writer.error)) reader=\(reader.status.rawValue) \(String(describing: reader.error))")
            sem.signal()
          }
          return
        }
      }
    }
  } catch { print("error", error); sem.signal() }
}
sem.wait()
