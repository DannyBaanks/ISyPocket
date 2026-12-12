import SwiftUI
import UIKit

// ISyPocket design tokens. Same values live in preview/tokens.css so the
// web preview and the app stay in step; change both together.
//
// Light: marfil background, carbón text. Dark: carbón background, marfil text.
// One accent, jade. Status is always shown with icon + words, never colour alone.

public enum PocketPalette {
    static func dynamic(light: UInt32, dark: UInt32) -> Color {
        Color(UIColor { traits in
            UIColor(pocketRGB: traits.userInterfaceStyle == .dark ? dark : light)
        })
    }

    public static let background   = dynamic(light: 0xF7F3EA, dark: 0x121413)
    public static let surface      = dynamic(light: 0xFFFDF8, dark: 0x1B1F1D)
    public static let surfaceRaised = dynamic(light: 0xFFFFFF, dark: 0x232826)
    public static let border       = dynamic(light: 0xE4DED1, dark: 0x2E3431)
    public static let textPrimary  = dynamic(light: 0x1D211F, dark: 0xEEF1EC)
    public static let textSecondary = dynamic(light: 0x545B56, dark: 0xA9B1AB)

    /// Jade. 5.1:1 on marfil, 8.9:1 on carbón.
    public static let accent       = dynamic(light: 0x1F7A5A, dark: 0x4CC79A)
    public static let accentSoft   = dynamic(light: 0xE1EFE7, dark: 0x1D3329)
    public static let onAccent     = dynamic(light: 0xFFFFFF, dark: 0x0B1F17)

    public static let attention    = dynamic(light: 0x8A5A00, dark: 0xF2C14E)
    public static let attentionSoft = dynamic(light: 0xFBF0D9, dark: 0x332A16)
    public static let danger       = dynamic(light: 0xA8322B, dark: 0xF2867E)
    public static let dangerSoft   = dynamic(light: 0xF8E3E0, dark: 0x3A2220)
    public static let neutralSoft  = dynamic(light: 0xEDE9E0, dark: 0x262B28)
}

public enum PocketSpace {
    public static let xs: CGFloat = 4
    public static let s: CGFloat = 8
    public static let m: CGFloat = 12
    public static let l: CGFloat = 16
    public static let xl: CGFloat = 24
    public static let xxl: CGFloat = 32
    /// Minimum hit target (Apple HIG).
    public static let tap: CGFloat = 44
}

public enum PocketRadius {
    public static let chip: CGFloat = 999
    public static let card: CGFloat = 20
    public static let button: CGFloat = 14
}

/// Text styles that follow Dynamic Type. Headings use the rounded design.
public enum PocketFont {
    public static let display = Font.system(.largeTitle, design: .rounded).weight(.bold)
    public static let title = Font.system(.title2, design: .rounded).weight(.semibold)
    public static let headline = Font.system(.headline, design: .rounded)
    public static let body = Font.body
    public static let callout = Font.callout
    public static let caption = Font.footnote
    public static let mono = Font.system(.footnote, design: .monospaced)
}

extension UIColor {
    convenience init(pocketRGB rgb: UInt32) {
        self.init(red: CGFloat((rgb >> 16) & 0xFF) / 255,
                  green: CGFloat((rgb >> 8) & 0xFF) / 255,
                  blue: CGFloat(rgb & 0xFF) / 255,
                  alpha: 1)
    }
}
