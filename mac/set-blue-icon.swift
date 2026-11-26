// Keeps the Dock icon blue when the Mac's icons are set to dark: pins CHIP's own icon
// on the app as a custom icon (the same as pasting it in Finder's Get Info), which macOS
// draws as it is. A plain .icns inside the app gets a black tile instead.
//   swift set-blue-icon.swift gen/icon.icns /Applications/CHIP.app
// For the unsigned build only: a signed app fails a strict signature check with a custom
// icon, so it needs an Icon Composer icon (Xcode) instead.
import AppKit

let args = CommandLine.arguments
guard args.count == 3, let icon = NSImage(contentsOfFile: args[1]),
      FileManager.default.fileExists(atPath: args[2] + "/Contents/Info.plist") else {
  FileHandle.standardError.write("usage: swift set-blue-icon.swift <icon.icns> <CHIP.app>\n".data(using: .utf8)!)
  exit(64)
}
guard NSWorkspace.shared.setIcon(icon, forFile: args[2], options: []) else {
  FileHandle.standardError.write("macOS did not set the icon on \(args[2])\n".data(using: .utf8)!)
  exit(1)
}
print("Blue icon set on \(args[2])")
