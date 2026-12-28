// Make a short silent H.264 sample on the Mac test runner.
import AVFoundation
import Foundation

let file = URL(fileURLWithPath: CommandLine.arguments[1])
let writer = try AVAssetWriter(outputURL: file, fileType: .mp4)
let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
    AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: 320, AVVideoHeightKey: 180
])
let pixels = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: nil)
writer.add(input)
guard writer.startWriting() else { fatalError(String(describing: writer.error)) }
writer.startSession(atSourceTime: .zero)
let deadline = Date().addingTimeInterval(45)
for frame in 0..<216 {
    while !input.isReadyForMoreMediaData {
        precondition(Date() < deadline && writer.status == .writing)
        Thread.sleep(forTimeInterval: 0.01)
    }
    var buffer: CVPixelBuffer?
    let code = CVPixelBufferCreate(nil, 320, 180, kCVPixelFormatType_32BGRA, nil, &buffer)
    guard code == kCVReturnSuccess, let data = buffer else { fatalError("No frame") }
    CVPixelBufferLockBaseAddress(data, [])
    let stride = CVPixelBufferGetBytesPerRow(data)
    let base = CVPixelBufferGetBaseAddress(data)!
    for y in 0..<180 {
        memset(base.advanced(by: y * stride), Int32(40 + (y + frame) % 160), stride)
    }
    CVPixelBufferUnlockBaseAddress(data, [])
    let time = CMTime(value: Int64(frame), timescale: 24)
    precondition(pixels.append(data, withPresentationTime: time))
}
input.markAsFinished()
let done = DispatchSemaphore(value: 0)
writer.finishWriting { done.signal() }
precondition(done.wait(timeout: .now() + 30) == .success)
guard writer.status == .completed else { fatalError(String(describing: writer.error)) }
