// Second local reading of the same immutable scan. macOS Vision runs
// on device. Use only with the pinned inputs checked by pages.mjs.
import Foundation
import Vision
import CoreGraphics
// Build with Swift 6. Keep compiler caches and working files private.
_ = umask(0o077)
let a=CommandLine.arguments
guard a.count>=5, FileManager.default.fileExists(atPath: a[1]), Double(a[3]) == 2200 else{fatalError("Use pinned volumes at width 2200")}
let input=URL(fileURLWithPath:a[1])
let doc=CGPDFDocument(input as CFURL)!
let output=URL(fileURLWithPath:a[2])
let dim=Double(a[3])!
for id in a[4...] {
 try autoreleasepool {
 let page=doc.page(at:Int(id)!)!
 let b=page.getBoxRect(.mediaBox)
 let scale=dim/b.width
 let wid=Int(b.width*scale),h=Int(b.height*scale)
 let ctx=CGContext(data:nil,width:wid,height:h,bitsPerComponent:8,bytesPerRow:0,space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.noneSkipLast.rawValue)!
 ctx.setFillColor(CGColor(gray:1,alpha:1))
 ctx.fill(CGRect(x:0,y:0,width:wid,height:h))
 ctx.scaleBy(x:scale,y:scale)
 ctx.translateBy(x:-b.minX,y:-b.minY)
 ctx.drawPDFPage(page)
 let image=ctx.makeImage()!
 let req=VNRecognizeTextRequest()
 req.recognitionLevel = .accurate
 req.usesLanguageCorrection=false
 req.recognitionLanguages=["en-US"]
 req.minimumTextHeight=0.004
 req.preferBackgroundProcessing=true
 let handler=VNImageRequestHandler(cgImage:image,options:[:])
 try handler.perform([req])
 var data=[[String:Any]]()
 let k=Double(h)/Double(wid)*1000
 for observation in req.results ?? [] {
  guard let top=observation.topCandidates(1).first else{continue}
  let text=top.string
  for seg in text.ranges(of:/\S+/){
   if let br=try? top.boundingBox(for:seg){
    let box=br.boundingBox
    data.append(["word":String(text[seg]),"x":Int((1000*box.minX).rounded()),"end":Int((1000*box.maxX).rounded()),"h":Int((k*box.height).rounded()),"y":Int((k*(1-box.minY)).rounded()),"confidence":top.confidence])
   }
  }
 }
 let out=output.appendingPathComponent(input.deletingPathExtension().lastPathComponent+"-"+id+".json")
 let blob=try JSONSerialization.data(withJSONObject:["items":data,"height":Int(k),"rotate":page.rotationAngle], options:.sortedKeys)
 try blob.write(to:out,options:[.atomic])
 print(out.lastPathComponent, data.count)
}
}
