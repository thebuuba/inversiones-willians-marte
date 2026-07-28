//
//  Inversiones_WMApp.swift
//  Inversiones WM
//
//  Created by Natanael on 6/26/26.
//

import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

@main
struct Inversiones_WMApp: App {
    init() {
#if canImport(UIKit)
        let textColor = UIColor(red: 0.09, green: 0.24, blue: 0.17, alpha: 1)
        UITextField.appearance().textColor = textColor
        UITextView.appearance().textColor = textColor
#endif
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
        }
    }
}
