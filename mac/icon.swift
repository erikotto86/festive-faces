// Draws the app icon (a tree on a red tile) at 1024 px. Usage: icon <out.png>
import Cocoa
let s: CGFloat = 1024
let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(s), pixelsHigh: Int(s), bitsPerSample: 8,
                           samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
                           bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
let tile = NSBezierPath(roundedRect: NSRect(x: 100, y: 100, width: 824, height: 824), xRadius: 185, yRadius: 185)
NSGradient(colors: [NSColor(red: 0.85, green: 0.13, blue: 0.16, alpha: 1), NSColor(red: 0.55, green: 0.05, blue: 0.09, alpha: 1)])!
    .draw(in: tile, angle: -90)
let text = NSAttributedString(string: "🎄", attributes: [.font: NSFont.systemFont(ofSize: 520)])
let size = text.size()
text.draw(at: NSPoint(x: (s - size.width) / 2, y: (s - size.height) / 2))
NSGraphicsContext.current?.flushGraphics()
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
