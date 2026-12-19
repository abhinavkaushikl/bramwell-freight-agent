// Renders the attachments of evals/inboxes/morning-2026-12-15 as real files the Shipment Reader can read:
// a PNG photo-style loading list and a text-based PDF delivery order. Uses macOS AppKit only.
// usage: swift render_attachments.swift <attachmentsDir>
import AppKit

let outDir = CommandLine.arguments[1]

typealias Line = (text: String, size: CGFloat, bold: Bool)
func draw(_ lines: [Line], in rect: CGRect, color: NSColor = .black, x: CGFloat = 48) {
  var y = rect.height - 56
  for l in lines {
    let font = l.bold ? NSFont.boldSystemFont(ofSize: l.size) : NSFont(name: "Menlo", size: l.size) ?? NSFont.systemFont(ofSize: l.size)
    NSAttributedString(string: l.text, attributes: [.font: font, .foregroundColor: color]).draw(at: CGPoint(x: x, y: y))
    y -= l.size * 1.65
  }
}

// ---- PNG: Boreal Timber loading list (disagrees with the email on pallet count: 18 vs 16) ----
let pngLines: [Line] = [
  ("BOREAL TIMBER OY — LOADING LIST", 26, true),
  ("Turku mill · Satamakatu 21, 20100 Turku, FI", 16, false),
  ("List no: BT-5521        Date: 2026-12-15", 16, false),
  ("", 10, false),
  ("Destination: Sadama 25, 10111 Tallinn, EE", 16, false),
  ("Loading date: 2026-12-16", 16, false),
  ("", 10, false),
  ("GOODS                         UNITS          GROSS", 16, true),
  ("Birch plywood 18 mm           18 pallets     11,200 kg", 16, false),
  ("", 10, false),
  ("Total pallets: 18             Total gross weight: 11,200 kg", 16, false),
  ("Handling: keep dry, tarpaulin trailer", 16, false),
  ("Loaded by: Dock B / signature on file", 14, false),
]
let size = NSSize(width: 900, height: 620)
let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(size.width), pixelsHigh: Int(size.height), bitsPerSample: 8, samplesPerPixel: 4,
                           hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
NSColor(calibratedRed: 0.97, green: 0.95, blue: 0.9, alpha: 1).setFill() // paper tone
CGRect(origin: .zero, size: size).fill()
draw(pngLines, in: CGRect(origin: .zero, size: size), color: NSColor(calibratedWhite: 0.12, alpha: 1))
NSGraphicsContext.restoreGraphicsState()
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "\(outDir)/loading-list-BT-5521.png"))

// ---- PDF: Alder Industrial delivery order (holds cargo, pallets, gross weight, PO) ----
var box = CGRect(x: 0, y: 0, width: 595, height: 842) // A4 points
let pdf = CGContext(URL(fileURLWithPath: "\(outDir)/DO-77310.pdf") as CFURL, mediaBox: &box, nil)!
pdf.beginPDFPage(nil)
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(cgContext: pdf, flipped: false)
let pdfLines: [Line] = [
  ("Alder Industrial Components GmbH", 18, true),
  ("Hafenstrasse 40, 44147 Dortmund, DE", 11, false),
  ("", 8, false),
  ("DELIVERY ORDER  DO-77310", 16, true),
  ("Customer PO: 4500-77310", 11, false),
  ("Ship to: Rue de l'Industrie 22, 4020 Liege, BE", 11, false),
  ("", 8, false),
  ("Item  Description                 Pallets   Gross weight", 11, true),
  ("1     Hydraulic valve blocks      8         5,960 kg", 11, false),
  ("", 8, false),
  ("Total: 8 pallets, gross weight 5,960 kg (net 5,520 kg)", 11, false),
  ("Handling: keep upright, do not double-stack", 11, false),
  ("", 8, false),
  ("Issued 2026-12-15 by Alder dispatch office", 9, false),
]
draw(pdfLines, in: box)
NSGraphicsContext.restoreGraphicsState()
pdf.endPDFPage()
pdf.closePDF()

// ---- Unsupported attachment: a .docx (zip container) the reader must not pretend to read ----
var docx = Data([0x50, 0x4B, 0x03, 0x04]) // "PK\x03\x04" zip header → sniffed as unsupported
docx.append("word/document.xml placeholder – packing list for Veldman order VM-2291".data(using: .utf8)!)
try! docx.write(to: URL(fileURLWithPath: "\(outDir)/packing-list-VM-2291.docx"))
print("attachments written to \(outDir)")
