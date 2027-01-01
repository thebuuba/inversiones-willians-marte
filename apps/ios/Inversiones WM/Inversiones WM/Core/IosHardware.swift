import Foundation
import SwiftUI
import Combine
#if canImport(CoreBluetooth)
@preconcurrency import CoreBluetooth
#endif
#if canImport(UIKit)
import UIKit
#endif
#if canImport(AVFoundation) && os(iOS)
@preconcurrency import AVFoundation
#endif

// MARK: - ESC/POS Thermal Receipt Formatter (58mm / 80mm)

public struct IosLoanReceiptData: Sendable {
    public let companyName: String
    public let companyPhone: String?
    public let clientName: String
    public let loanNumber: Int
    public let amountPaid: Double
    public let remainingBalance: Double
    public let paymentDate: String
    public let paymentMethod: String
    public let reference: String?
    public let notes: String?

    public init(companyName: String, companyPhone: String?, clientName: String, loanNumber: Int, amountPaid: Double, remainingBalance: Double, paymentDate: String, paymentMethod: String, reference: String?, notes: String?) {
        self.companyName = companyName
        self.companyPhone = companyPhone
        self.clientName = clientName
        self.loanNumber = loanNumber
        self.amountPaid = amountPaid
        self.remainingBalance = remainingBalance
        self.paymentDate = paymentDate
        self.paymentMethod = paymentMethod
        self.reference = reference
        self.notes = notes
    }
}

public enum IosEscPosFormatter {
    public static func sanitize(_ text: String) -> String {
        let folded = text.folding(options: [.diacriticInsensitive, .widthInsensitive], locale: Locale(identifier: "es_DO"))
        let cleaned = folded
            .replacingOccurrences(of: "¡", with: "")
            .replacingOccurrences(of: "¿", with: "")
            .replacingOccurrences(of: "—", with: "-")
            .replacingOccurrences(of: "·", with: "-")
            .replacingOccurrences(of: "•", with: "*")
        return String(cleaned.unicodeScalars.filter { $0.value >= 32 && $0.value <= 126 })
    }

    private static func line(_ label: String, _ value: String, width: Int) -> String {
        let l = sanitize(label)
        let v = sanitize(value)
        let spaces = max(1, width - l.count - v.count)
        return l + String(repeating: " ", count: spaces) + v + "\n"
    }

    public static func loanPaymentEscPos(_ d: IosLoanReceiptData, widthChars: Int = 32) -> Data {
        let w = widthChars == 48 ? 48 : 32
        let sep = String(repeating: "-", count: w) + "\n"
        var out = Data([0x1B, 0x40]) // Init
        out.append(Data([0x1B, 0x61, 1, 0x1B, 0x45, 1])) // Center + Bold
        out.append(Data((sanitize(d.companyName).uppercased() + "\n").utf8))
        out.append(Data([0x1B, 0x45, 0]))
        if let phone = d.companyPhone, !phone.isEmpty {
            out.append(Data((sanitize(phone) + "\n").utf8))
        }
        out.append(Data("RECIBO DE PAGO\n".utf8))
        out.append(Data([0x1B, 0x61, 0])) // Left
        out.append(Data(sep.utf8))
        out.append(Data(line("Cliente:", d.clientName, width: w).utf8))
        out.append(Data(line("Prestamo:", "#\(d.loanNumber)", width: w).utf8))
        out.append(Data(line("Fecha:", IwmFormat.shortDate(d.paymentDate), width: w).utf8))
        out.append(Data(line("Metodo:", d.paymentMethod, width: w).utf8))
        if let ref = d.reference, !ref.isEmpty {
            out.append(Data(line("Ref:", ref, width: w).utf8))
        }
        out.append(Data(sep.utf8))
        out.append(Data([0x1B, 0x45, 1]))
        out.append(Data(line("MONTO PAGADO:", IwmFormat.dop(d.amountPaid), width: w).utf8))
        out.append(Data(line("SALDO RESTANTE:", IwmFormat.dop(d.remainingBalance), width: w).utf8))
        out.append(Data([0x1B, 0x45, 0]))
        out.append(Data(sep.utf8))
        out.append(Data([0x1B, 0x61, 1]))
        out.append(Data("Gracias por su pago!\n".utf8))
        out.append(Data([0x1B, 0x64, 4, 0x1D, 0x56, 0x42, 0x00])) // Feed + Cut
        return out
    }

    public static func loanPaymentWhatsApp(_ d: IosLoanReceiptData) -> String {
        """
        *\(d.companyName)*
        Recibo de Pago · Préstamo #\(d.loanNumber)
        Cliente: \(d.clientName)
        Fecha: \(IwmFormat.shortDate(d.paymentDate))
        Método: \(d.paymentMethod)
        *Monto pagado:* \(IwmFormat.dop(d.amountPaid))
        *Saldo restante:* \(IwmFormat.dop(d.remainingBalance))
        ¡Gracias por su pago!
        """
    }

    public static func payrollHandoverEscPos(companyName: String, clientName: String, bankCard: String, withdrawn: Double, applied: Double, change: Double, widthChars: Int = 32) -> Data {
        let w = widthChars == 48 ? 48 : 32
        let sep = String(repeating: "-", count: w) + "\n"
        var out = Data([0x1B, 0x40, 0x1B, 0x61, 1, 0x1B, 0x45, 1])
        out.append(Data((sanitize(companyName).uppercased() + "\n").utf8))
        out.append(Data("ENTREGA DE SOBRANTE\n".utf8))
        out.append(Data([0x1B, 0x45, 0, 0x1B, 0x61, 0]))
        out.append(Data(sep.utf8))
        out.append(Data(line("Cliente:", clientName, width: w).utf8))
        out.append(Data(line("Tarjeta:", bankCard, width: w).utf8))
        out.append(Data(line("Fecha:", IwmFormat.shortDate(IwmFormat.todayIso()), width: w).utf8))
        out.append(Data(sep.utf8))
        out.append(Data(line("Retirado:", IwmFormat.dop(withdrawn), width: w).utf8))
        out.append(Data(line("Cobrado:", IwmFormat.dop(applied), width: w).utf8))
        out.append(Data([0x1B, 0x45, 1]))
        out.append(Data(line("ENTREGADO:", IwmFormat.dop(change), width: w).utf8))
        out.append(Data([0x1B, 0x45, 0]))
        out.append(Data(sep.utf8))
        out.append(Data("\nFirma: ______________________\n".utf8))
        out.append(Data([0x1B, 0x64, 4, 0x1D, 0x56, 0x42, 0x00]))
        return out
    }

    public static func cashSummaryEscPos(companyName: String, day: CashLedgerDay, widthChars: Int = 32) -> Data {
        let w = widthChars == 48 ? 48 : 32
        let sep = String(repeating: "-", count: w) + "\n"
        var out = Data([0x1B, 0x40, 0x1B, 0x61, 1, 0x1B, 0x45, 1])
        out.append(Data((sanitize(companyName).uppercased() + "\n").utf8))
        out.append(Data("CUADRE DE CAJA\n".utf8))
        out.append(Data([0x1B, 0x45, 0, 0x1B, 0x61, 0]))
        out.append(Data(line("Fecha:", IwmFormat.shortDate(day.date), width: w).utf8))
        out.append(Data(sep.utf8))
        out.append(Data(line("Apertura:", IwmFormat.dop(day.totals.openingBalance), width: w).utf8))
        out.append(Data(line("Entradas:", IwmFormat.dop(day.totals.income), width: w).utf8))
        out.append(Data(line("Salidas:", IwmFormat.dop(day.totals.expense), width: w).utf8))
        out.append(Data([0x1B, 0x45, 1]))
        out.append(Data(line("DISPONIBLE:", IwmFormat.dop(day.totals.availableBalance), width: w).utf8))
        out.append(Data([0x1B, 0x45, 0]))
        out.append(Data(sep.utf8))
        for m in day.movements.prefix(30) {
            let prefix = m.type == "IN" ? "+" : "-"
            out.append(Data(line("\(prefix) \(m.person.prefix(16))", IwmFormat.dop(m.amount, decimals: 0), width: w).utf8))
        }
        out.append(Data([0x1B, 0x64, 4, 0x1D, 0x56, 0x42, 0x00]))
        return out
    }

    public static func testReceiptEscPos(companyName: String, printerName: String, widthChars: Int = 32) -> Data {
        let w = widthChars == 48 ? 48 : 32
        let sep = String(repeating: "-", count: w) + "\n"
        var out = Data([0x1B, 0x40, 0x1B, 0x61, 1, 0x1B, 0x45, 1])
        out.append(Data((sanitize(companyName).uppercased() + "\n").utf8))
        out.append(Data("PRUEBA DE IMPRESORA\n".utf8))
        out.append(Data([0x1B, 0x45, 0, 0x1B, 0x61, 0]))
        out.append(Data(sep.utf8))
        out.append(Data(line("Impresora:", printerName, width: w).utf8))
        out.append(Data(line("Papel:", w == 48 ? "80mm (48 col)" : "58mm (32 col)", width: w).utf8))
        out.append(Data(line("Estado:", "CONECTADA OK", width: w).utf8))
        out.append(Data(sep.utf8))
        out.append(Data([0x1B, 0x64, 4, 0x1D, 0x56, 0x42, 0x00]))
        return out
    }
}

// MARK: - Thermal 76mm HTML Receipt Builder (Office PC Bridge & AirPrint)

public enum IosReceiptHtmlBuilder {
    private static func esc(_ text: String) -> String {
        text
            .replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
            .replacingOccurrences(of: "\"", with: "&quot;")
            .replacingOccurrences(of: "'", with: "&#39;")
    }

    private static func wrap(title: String, subtitle: String?, headerMeta: String?, bodyRows: String, footer: String) -> String {
        let subHtml = subtitle.flatMap { $0.isEmpty ? nil : "<div class=\"sub\">\(esc($0))</div>" } ?? ""
        let metaHtml = headerMeta.flatMap { $0.isEmpty ? nil : "<div class=\"meta\">\(esc($0))</div>" } ?? ""
        return """
        <!doctype html>
        <html lang="es">
        <head>
        <meta charset="utf-8" />
        <style>
          @page { size: 76mm auto; margin: 0; }
          * { box-sizing: border-box; }
          html, body {
            margin: 0;
            padding: 0;
            background: #fff;
            color: #000;
            font-family: Arial, Helvetica, sans-serif;
            font-size: 11px;
            line-height: 1.35;
          }
          .ticket { width: 72mm; margin: 0 auto; padding: 3mm 2mm 4mm; }
          .center { text-align: center; }
          .brand { font-size: 13px; font-weight: 700; letter-spacing: 0.3px; text-transform: uppercase; }
          .sub { font-size: 11px; font-weight: 700; margin-top: 2px; }
          .meta { font-size: 10px; margin-top: 1px; }
          .divider { border: 0; border-top: 1px dashed #000; margin: 6px 0; }
          table { width: 100%; border-collapse: collapse; }
          td { padding: 2px 0; vertical-align: top; }
          td.label { color: #000; padding-right: 6px; }
          td.val { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
          tr.total td { font-size: 12px; font-weight: 700; padding-top: 4px; }
          .footer { text-align: center; font-size: 10px; margin-top: 6px; }
          .sign { margin-top: 18px; border-top: 1px solid #000; padding-top: 3px; text-align: center; font-size: 10px; }
        </style>
        </head>
        <body>
          <div class="ticket">
            <div class="center">
              <div class="brand">\(esc(title))</div>
              \(subHtml)
              \(metaHtml)
            </div>
            <hr class="divider" />
            <table>\(bodyRows)</table>
            <hr class="divider" />
            \(footer)
          </div>
        </body>
        </html>
        """
    }

    private static func row(_ label: String, _ value: String, bold: Bool = false) -> String {
        let cls = bold ? " class=\"total\"" : ""
        return "<tr\(cls)><td class=\"label\">\(esc(label))</td><td class=\"val\">\(esc(value))</td></tr>"
    }

    public static func loanPaymentReceipt(_ receipt: IosLoanReceiptData) -> String {
        var rows = ""
        rows += row("Cliente", receipt.clientName)
        rows += row("Préstamo", "#\(receipt.loanNumber)")
        rows += row("Fecha", IwmFormat.shortDate(receipt.paymentDate))
        rows += row("Método", receipt.paymentMethod)
        if let ref = receipt.reference, !ref.isEmpty {
            rows += row("Referencia", ref)
        }
        rows += "<tr><td colspan=\"2\"><hr class=\"divider\" /></td></tr>"
        rows += row("MONTO PAGADO", IwmFormat.dop(receipt.amountPaid), bold: true)
        rows += row("SALDO RESTANTE", IwmFormat.dop(receipt.remainingBalance), bold: true)
        if let notes = receipt.notes, !notes.isEmpty {
            rows += "<tr><td colspan=\"2\" style=\"padding-top:4px;font-size:10px\">Nota: \(esc(notes))</td></tr>"
        }
        return wrap(
            title: receipt.companyName,
            subtitle: "RECIBO DE PAGO",
            headerMeta: receipt.companyPhone,
            bodyRows: rows,
            footer: "<div class=\"footer\">¡Gracias por su pago!</div>"
        )
    }

    public static func payrollHandoverReceipt(
        companyName: String,
        clientName: String,
        bankCard: String? = nil,
        periodLabel: String,
        withdrawn: Double,
        applied: Double,
        change: Double,
        lines: [(String, String)] = []
    ) -> String {
        var rows = ""
        rows += row("Cliente", clientName)
        if let bankCard, !bankCard.isEmpty {
            rows += row("Tarjeta", bankCard)
        }
        rows += row("Período", periodLabel)
        rows += row("Fecha", IwmFormat.shortDate(IwmFormat.todayIso()))
        for (k, v) in lines {
            rows += row(k, v)
        }
        rows += "<tr><td colspan=\"2\"><hr class=\"divider\" /></td></tr>"
        rows += row("Retirado", IwmFormat.dop(withdrawn))
        rows += row("Cobrado", IwmFormat.dop(applied))
        rows += row("ENTREGADO", IwmFormat.dop(change), bold: true)
        return wrap(
            title: companyName,
            subtitle: "ENTREGA DE SOBRANTE",
            headerMeta: nil,
            bodyRows: rows,
            footer: "<div class=\"sign\">Firma del cliente</div>"
        )
    }

    public static func cashCuadre(
        companyName: String,
        date: String,
        opening: Double,
        income: Double,
        expense: Double,
        available: Double,
        movementsCount: Int
    ) -> String {
        var rows = ""
        rows += row("Fecha", IwmFormat.shortDate(date))
        rows += row("Movimientos", "\(movementsCount)")
        rows += "<tr><td colspan=\"2\"><hr class=\"divider\" /></td></tr>"
        rows += row("Apertura", IwmFormat.dop(opening))
        rows += row("Entradas", IwmFormat.dop(income))
        rows += row("Salidas", IwmFormat.dop(expense))
        rows += row("DISPONIBLE", IwmFormat.dop(available), bold: true)
        return wrap(
            title: companyName,
            subtitle: "CUADRE DE CAJA",
            headerMeta: nil,
            bodyRows: rows,
            footer: "<div class=\"footer\">Documento generado desde iPhone</div>"
        )
    }

    public static func testTicket(deviceName: String, companyName: String = "Inversiones Willians Marte") -> String {
        let df = DateFormatter()
        df.locale = Locale(identifier: "es_DO")
        df.dateFormat = "dd/MM/yyyy HH:mm"
        var rows = ""
        rows += row("Origen", deviceName)
        rows += row("Fecha", df.string(from: Date()))
        rows += row("Formato", "Térmico 76mm")
        rows += row("Estado", "CONECTADA OK", bold: true)
        return wrap(
            title: companyName,
            subtitle: "PRUEBA DE IMPRESIÓN REMOTA",
            headerMeta: "iPhone → PC de oficina",
            bodyRows: rows,
            footer: "<div class=\"footer\">Impresión automática lista ✓</div>"
        )
    }
}

// MARK: - BLE Thermal Printer Manager + AirPrint Fallback

public struct DiscoveredBlePrinter: Identifiable, Equatable, Sendable {
    public let id: String
    public let name: String
}

@MainActor
public final class IosPrinterManager: NSObject, ObservableObject {
    @Published public private(set) var discoveredPrinters: [DiscoveredBlePrinter] = []
    @Published public private(set) var isScanning = false
    @Published public private(set) var statusMessage: String?

#if canImport(CoreBluetooth)
    private var central: CBCentralManager?
    private var peripherals: [String: CBPeripheral] = [:]
    private var pendingPayload: Data?
    private var pendingTargetId: String?
    private var printContinuation: CheckedContinuation<Void, Error>?
#endif

    public func startScan() {
#if canImport(CoreBluetooth)
        discoveredPrinters = []
        statusMessage = "Buscando impresoras Bluetooth BLE..."
        isScanning = true
        if central == nil {
            central = CBCentralManager(delegate: self, queue: .main)
        } else if central?.state == .poweredOn {
            central?.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
        }
#else
        statusMessage = "Bluetooth solo disponible en dispositivo iOS."
#endif
    }

    public func stopScan() {
#if canImport(CoreBluetooth)
        central?.stopScan()
#endif
        isScanning = false
    }

    public func printEscPos(targetId: String, data: Data) async throws {
#if canImport(CoreBluetooth)
        guard let peripheral = peripherals[targetId] ?? central?.retrievePeripherals(withIdentifiers: [UUID(uuidString: targetId)].compactMap { $0 }).first else {
            throw IwmApiError.http(400, "No se encontró la impresora Bluetooth. Escanea de nuevo o usa AirPrint.")
        }
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
            self.pendingPayload = data
            self.pendingTargetId = targetId
            self.printContinuation = continuation
            peripheral.delegate = self
            self.central?.connect(peripheral, options: nil)
        }
#else
        throw IwmApiError.http(400, "Impresión Bluetooth disponible solo en iPhone.")
#endif
    }

    public func printAirPrintHtml(title: String, html: String) {
#if canImport(UIKit)
        let controller = UIPrintInteractionController.shared
        let info = UIPrintInfo(dictionary: nil)
        info.outputType = .general
        info.jobName = title
        controller.printInfo = info
        controller.printFormatter = UIMarkupTextPrintFormatter(markupText: html)
        controller.present(animated: true)
#endif
    }

    public func buildReceiptHtml(title: String, lines: [(String, String)], footer: String = "¡Gracias por su pago!") -> String {
        let rows = lines.map { "<tr><td style='color:#5A5975;padding:4px 0'>\($0.0)</td><td style='text-align:right;font-weight:700;padding:4px 0'>\($0.1)</td></tr>" }.joined()
        return """
        <html><body style="font-family:-apple-system,sans-serif;max-width:300px;margin:0 auto;color:#201F36;font-size:13px">
        <h3 style="text-align:center;margin:0 0 8px 0">\(title)</h3>
        <hr style="border:none;border-top:1px dashed #ccc"/>
        <table style="width:100%;border-collapse:collapse">\(rows)</table>
        <hr style="border:none;border-top:1px dashed #ccc"/>
        <p style="text-align:center;font-size:12px;color:#5A5975">\(footer)</p>
        </body></html>
        """
    }
}

#if canImport(CoreBluetooth)
extension IosPrinterManager: @preconcurrency CBCentralManagerDelegate, @preconcurrency CBPeripheralDelegate {
    public func centralManagerDidUpdateState(_ central: CBCentralManager) {
        switch central.state {
        case .poweredOn:
            if isScanning {
                central.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
            }
        case .unauthorized:
            isScanning = false
            statusMessage = "Activa el permiso de Bluetooth en Ajustes del iPhone."
        case .poweredOff:
            isScanning = false
            statusMessage = "Enciende el Bluetooth en tu iPhone."
        default:
            break
        }
    }

    public func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
        let name = peripheral.name ?? (advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? ""
        guard !name.isEmpty else { return }
        let id = peripheral.identifier.uuidString
        peripherals[id] = peripheral
        if !discoveredPrinters.contains(where: { $0.id == id }) {
            discoveredPrinters.append(DiscoveredBlePrinter(id: id, name: name))
        }
    }

    public func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        peripheral.discoverServices(nil)
    }

    public func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        printContinuation?.resume(throwing: error ?? IwmApiError.http(500, "No se pudo conectar a la impresora."))
        printContinuation = nil
    }

    public func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        guard let services = peripheral.services else { return }
        for service in services {
            peripheral.discoverCharacteristics(nil, for: service)
        }
    }

    public func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        guard let chars = service.characteristics else { return }
        for ch in chars where ch.properties.contains(.writeWithoutResponse) || ch.properties.contains(.write) {
            guard let payload = pendingPayload else { return }
            pendingPayload = nil
            let writeType: CBCharacteristicWriteType = ch.properties.contains(.writeWithoutResponse) ? .withoutResponse : .withResponse
            let chunkSize = max(20, min(180, peripheral.maximumWriteValueLength(for: writeType)))
            var offset = 0
            while offset < payload.count {
                let end = min(offset + chunkSize, payload.count)
                peripheral.writeValue(payload.subdata(in: offset..<end), for: ch, type: writeType)
                offset = end
            }
            let targetId = peripheral.identifier.uuidString
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self] in
                guard let self else { return }
                if let target = self.peripherals[targetId] {
                    self.central?.cancelPeripheralConnection(target)
                }
                self.printContinuation?.resume()
                self.printContinuation = nil
            }
            return
        }
    }
}
#endif

#if canImport(UIKit)
public func iwmDownscaleJpeg(_ image: UIImage, maxDimension: CGFloat = 1600, quality: CGFloat = 0.80) -> Data? {
    let maxSide = max(image.size.width, image.size.height)
    let resized: UIImage
    if maxSide > maxDimension {
        let scale = maxDimension / maxSide
        let size = CGSize(width: image.size.width * scale, height: image.size.height * scale)
        let renderer = UIGraphicsImageRenderer(size: size)
        resized = renderer.image { _ in image.draw(in: CGRect(origin: .zero, size: size)) }
    } else {
        resized = image
    }
    return resized.jpegData(compressionQuality: quality)
}

public func iwmDownscaleJpegData(_ rawData: Data, maxDimension: CGFloat = 1600, quality: CGFloat = 0.80) -> Data? {
    guard let img = UIImage(data: rawData) else { return rawData }
    return iwmDownscaleJpeg(img, maxDimension: maxDimension, quality: quality)
}
#else
public func iwmDownscaleJpegData(_ rawData: Data, maxDimension: CGFloat = 1600, quality: CGFloat = 0.80) -> Data? {
    rawData
}
#endif

// MARK: - Continuous Live Camera (Burst Multi-Photo Voucher Capture)

#if canImport(AVFoundation) && canImport(UIKit) && os(iOS)
@MainActor
public final class IosContinuousCameraController: NSObject, ObservableObject {
    @Published public private(set) var isReady = false
    @Published public private(set) var isAuthorized = true
    @Published public private(set) var isTorchOn = false
    @Published public private(set) var errorMessage: String?

    fileprivate let session = AVCaptureSession()
    private let photoOutput = AVCapturePhotoOutput()
    private let sessionQueue = DispatchQueue(label: "com.iwm.voucher.camera")
    private var videoDevice: AVCaptureDevice?
    private var configured = false
    private var activeDelegates: [UUID: PhotoCaptureDelegateProxy] = [:]
    private var isCapturingPhoto = false
    private var pendingCaptureCompletions: [@MainActor (Data?) -> Void] = []

    public func start() {
        let status = AVCaptureDevice.authorizationStatus(for: .video)
        switch status {
        case .authorized:
            isAuthorized = true
            configureAndStart()
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .video) { [weak self] granted in
                Task { @MainActor in
                    guard let self else { return }
                    self.isAuthorized = granted
                    if granted {
                        self.configureAndStart()
                    } else {
                        self.errorMessage = "Activa el permiso de cámara en Ajustes."
                    }
                }
            }
        default:
            isAuthorized = false
            errorMessage = "Activa el permiso de cámara en Ajustes."
        }
    }

    public func stop() {
        let session = self.session
        sessionQueue.async {
            if session.isRunning { session.stopRunning() }
        }
        isReady = false
    }

    public func toggleTorch() {
        guard let device = videoDevice, device.hasTorch else { return }
        let next = !isTorchOn
        do {
            try device.lockForConfiguration()
            device.torchMode = next ? .on : .off
            device.unlockForConfiguration()
            isTorchOn = next
        } catch {
            // Ignore torch errors on devices without flash
        }
    }

    public func capturePhoto(completion: @escaping @MainActor (Data?) -> Void) {
        guard isReady else {
            completion(nil)
            return
        }
        if isCapturingPhoto {
            // Queue rapid burst taps (max 6 queued shots) so tapping 3-5 times fast never drops or fails
            if pendingCaptureCompletions.count < 6 {
                pendingCaptureCompletions.append(completion)
            } else {
                completion(nil)
            }
            return
        }
        executeCapture(completion: completion)
    }

    private func executeCapture(completion: @escaping @MainActor (Data?) -> Void) {
        guard isReady else {
            isCapturingPhoto = false
            completion(nil)
            return
        }
        isCapturingPhoto = true
        let id = UUID()
        let proxy = PhotoCaptureDelegateProxy { [weak self] data in
            Task { @MainActor in
                guard let self else { return }
                self.activeDelegates.removeValue(forKey: id)
                self.isCapturingPhoto = false
                completion(data)
                if !self.pendingCaptureCompletions.isEmpty {
                    let next = self.pendingCaptureCompletions.removeFirst()
                    self.executeCapture(completion: next)
                }
            }
        }
        activeDelegates[id] = proxy
        let output = self.photoOutput
        sessionQueue.async {
            let settings: AVCapturePhotoSettings
            if output.availablePhotoCodecTypes.contains(.jpeg) {
                settings = AVCapturePhotoSettings(format: [AVVideoCodecKey: AVVideoCodecType.jpeg])
            } else {
                settings = AVCapturePhotoSettings()
            }
            output.capturePhoto(with: settings, delegate: proxy)
        }
    }

    private func configureAndStart() {
        if configured {
            let session = self.session
            sessionQueue.async {
                if !session.isRunning { session.startRunning() }
                Task { @MainActor [weak self] in self?.isReady = true }
            }
            return
        }
        let session = self.session
        let output = self.photoOutput
        sessionQueue.async { [weak self] in
            session.beginConfiguration()
            session.sessionPreset = session.canSetSessionPreset(.hd1920x1080) ? .hd1920x1080 : .high
            guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back),
                  let input = try? AVCaptureDeviceInput(device: device),
                  session.canAddInput(input),
                  session.canAddOutput(output) else {
                session.commitConfiguration()
                Task { @MainActor in
                    self?.errorMessage = "Cámara trasera no disponible."
                }
                return
            }
            session.addInput(input)
            session.addOutput(output)
            session.commitConfiguration()
            session.startRunning()
            Task { @MainActor in
                self?.videoDevice = device
                self?.configured = true
                self?.isReady = true
            }
        }
    }
}

private final class PhotoCaptureDelegateProxy: NSObject, AVCapturePhotoCaptureDelegate, @unchecked Sendable {
    private let handler: (Data?) -> Void
    init(handler: @escaping (Data?) -> Void) { self.handler = handler }

    func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?) {
        guard error == nil, let raw = photo.fileDataRepresentation() else {
            handler(nil)
            return
        }
        DispatchQueue.global(qos: .userInitiated).async {
            let compressed = iwmDownscaleJpegData(raw, maxDimension: 1600, quality: 0.78)
            self.handler(compressed)
        }
    }
}

public struct IosContinuousCameraPreview: UIViewRepresentable {
    @ObservedObject public var controller: IosContinuousCameraController

    public init(controller: IosContinuousCameraController) {
        self.controller = controller
    }

    public func makeUIView(context: Context) -> CameraPreviewUIView {
        let view = CameraPreviewUIView()
        view.previewLayer.session = controller.session
        view.previewLayer.videoGravity = .resizeAspectFill
        return view
    }

    public func updateUIView(_ uiView: CameraPreviewUIView, context: Context) {
        if uiView.previewLayer.session !== controller.session {
            uiView.previewLayer.session = controller.session
        }
    }

    public final class CameraPreviewUIView: UIView {
        override public class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
        var previewLayer: AVCaptureVideoPreviewLayer { layer as! AVCaptureVideoPreviewLayer }
    }
}
#else
@MainActor
public final class IosContinuousCameraController: ObservableObject {
    @Published public private(set) var isReady = false
    @Published public private(set) var isAuthorized = false
    @Published public private(set) var isTorchOn = false
    @Published public private(set) var errorMessage: String? = "Cámara disponible en iPhone."
    public init() {}
    public func start() {}
    public func stop() {}
    public func toggleTorch() {}
    public func capturePhoto(completion: @escaping @MainActor (Data?) -> Void) { completion(nil) }
}

public struct IosContinuousCameraPreview: View {
    @ObservedObject public var controller: IosContinuousCameraController
    public init(controller: IosContinuousCameraController) { self.controller = controller }
    public var body: some View {
        Color.black
    }
}
#endif

// MARK: - Native iOS Single Camera Picker (Documents & Requests)

#if canImport(UIKit)
public struct IosCameraCaptureSheet: UIViewControllerRepresentable {
    public let onCaptured: (Data) -> Void
    public let onCancel: () -> Void

    public init(onCaptured: @escaping (Data) -> Void, onCancel: @escaping () -> Void) {
        self.onCaptured = onCaptured
        self.onCancel = onCancel
    }

    public func makeCoordinator() -> Coordinator { Coordinator(parent: self) }

    public func makeUIViewController(context: Context) -> UIImagePickerController {
        let picker = UIImagePickerController()
        picker.sourceType = UIImagePickerController.isSourceTypeAvailable(.camera) ? .camera : .photoLibrary
        picker.delegate = context.coordinator
        return picker
    }

    public func updateUIViewController(_ uiViewController: UIImagePickerController, context: Context) {}

    public final class Coordinator: NSObject, UINavigationControllerDelegate, UIImagePickerControllerDelegate {
        let parent: IosCameraCaptureSheet
        init(parent: IosCameraCaptureSheet) { self.parent = parent }

        public func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
            parent.onCancel()
        }

        public func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            guard let image = info[.originalImage] as? UIImage else {
                parent.onCancel()
                return
            }
            let resized = downscale(image, maxDimension: 1600)
            if let data = resized.jpegData(compressionQuality: 0.82) {
                parent.onCaptured(data)
            } else {
                parent.onCancel()
            }
        }

        private func downscale(_ image: UIImage, maxDimension: CGFloat) -> UIImage {
            let maxSide = max(image.size.width, image.size.height)
            guard maxSide > maxDimension else { return image }
            let scale = maxDimension / maxSide
            let size = CGSize(width: image.size.width * scale, height: image.size.height * scale)
            let renderer = UIGraphicsImageRenderer(size: size)
            return renderer.image { _ in image.draw(in: CGRect(origin: .zero, size: size)) }
        }
    }
}
#else
public struct IosCameraCaptureSheet: View {
    public let onCaptured: (Data) -> Void
    public let onCancel: () -> Void
    public init(onCaptured: @escaping (Data) -> Void, onCancel: @escaping () -> Void) {
        self.onCaptured = onCaptured
        self.onCancel = onCancel
    }
    public var body: some View {
        VStack(spacing: 12) {
            Text("Cámara disponible en iPhone")
            Button("Cerrar", action: onCancel)
        }
        .padding()
    }
}
#endif
