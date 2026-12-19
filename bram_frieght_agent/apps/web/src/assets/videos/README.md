# Sign-in brand film

| File | Use | Encode | Size |
|---|---|---|---|
| `bramwell-logistics.hevc.mp4` | desktop, browsers that decode HEVC (Safari, Chrome/Edge with hardware support) | HEVC 1280×720, 23.976 fps, ~1.5 Mb/s | 4.8 MB |
| `bramwell-logistics.mp4` | desktop fallback, every browser | H.264 High 1280×720, ~2.4 Mb/s | 7.8 MB |
| `bramwell-logistics-mobile.mp4` | screens ≤ 760 px and Save-Data | H.264 640×360, ~0.7 Mb/s | 2.3 MB |
| `../images/bramwell-poster.jpg`, `bramwell-poster-mobile.jpg` | first frame, painted before the video plays and kept if it fails | JPEG | 122 KB / 43 KB |

All three are the same 25.8 s silent loop with no audio track. The moov atom comes first (fast start), and there is a keyframe every 2 s.

## Edit (storyline)

| Time | Scene | Source clip |
|---|---|---|
| 0.0–4.6 s | 1 Mountain highway: trucks on a cut through a mountain range (aerial) | Mixkit #52428 "Flying over a busy highway serpentine by the mountains" |
| 4.6–9.4 s | 2 Forest highway: semi-trucks along a tree-lined corridor below forested hills | Mixkit #44284 "Cars and trucks crossing on a highway in nature" |
| 9.4–14.2 s | 3 Convoy: freightliners on a winding valley road (aerial) | Mixkit #52447 "From an aerial view several freightliners traverse the black asphalt" |
| 14.2–20.0 s | 4 Bridge: container truck crossing a tall viaduct over a forested canyon | Mixkit #100338 "Truck crossing a tall bridge over lush forest" |
| 20.0–25.2 s | 5 Golden hour: highway running to the sunset horizon | Mixkit #50262 "Natural aerial panorama around a road at sunset" |
| 25.2–25.8 s | 6 Return: crossfades into the exact opening frames, so the loop has no visible seam | #52428 again |

The film uses 1.2 s crossfades and a slow 4–7 % push-in on each shot. Colour grading is applied in CSS (`.cine-video` filter and the `.cine-grade` overlay), so it can be tuned without re-encoding.

## Licence

All five source clips are from [Mixkit](https://mixkit.co), and each clip page lists it under the **Mixkit Stock Video Free License** (checked 2026-12-19; one candidate, #26005, was dropped because it is under the *Restricted* licence) (https://mixkit.co/license/#videoFree). The licence allows commercial and non-commercial use in a project such as a website or app, and needs no attribution. It does not allow redistributing the clips as stand-alone stock footage. Re-check the licence page before launch.

## Rebuild

`scripts/video/compose.swift` builds the film with macOS AVFoundation (no ffmpeg needed):

```bash
# download the 720p sources into a folder as <id>.mp4, e.g. https://assets.mixkit.co/videos/52428/52428-720.mp4
# (the 100xxx clips are listed on their mixkit.co pages under active_storage/video_items/…)
swiftc -O scripts/video/compose.swift -o /tmp/compose   # add -sdk <older SDK> if the toolchain and SDK differ
/tmp/compose <srcDir> bramwell-logistics.mp4        1280 720 2400000 h264
/tmp/compose <srcDir> bramwell-logistics.hevc.mp4   1280 720 1500000 hevc
/tmp/compose <srcDir> bramwell-logistics-mobile.mp4  640 360  700000 h264
```

If you change the cut, update `SCENES` in `components/auth/CinematicBackground.tsx` (scene start = middle of each crossfade).
