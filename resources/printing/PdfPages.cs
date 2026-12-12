using System;
using System.IO;
using System.Collections.Generic;
using Windows.Data.Pdf;
using Windows.Foundation;
using System.Threading;
using Windows.Storage.Streams;

internal static class PdfPages {
    private static void Finish(IAsyncInfo operation) {
        while (operation.Status == AsyncStatus.Started) Thread.Sleep(5);
        if (operation.Status != AsyncStatus.Completed) throw new IOException("PDF operation failed");
    }
    // Reads only the archived PDF supplied by the parent through standard input.
    private static int Main(string[] args) {
        try {
            int selected = int.Parse(args[0]), width = int.Parse(args[1]);
            if (selected < -1 || width < 1 || width > 2000) return 1;
            using (var source = new InMemoryRandomAccessStream()) {
                using (var writer = new DataWriter(source)) {
                    writer.WriteBytes(Convert.FromBase64String(Console.In.ReadToEnd()));
                    var store = writer.StoreAsync(); Finish(store); store.GetResults();
                    writer.DetachStream();
                }
                source.Seek(0);
                var load = PdfDocument.LoadFromStreamAsync(source); Finish(load);
                var pdf = load.GetResults();
                if (pdf.PageCount > 40 || selected >= pdf.PageCount) return 1;
                var images = new List<string>();
                long size = 0;
                for (uint index = 0; index < pdf.PageCount; index++) {
                    if (selected >= 0 && selected != index) continue;
                    using (var page = pdf.GetPage(index))
                    using (var output = new InMemoryRandomAccessStream()) {
                        var options = new PdfPageRenderOptions { DestinationWidth = (uint)width };
                        var render = page.RenderToStreamAsync(output, options); Finish(render); render.GetResults();
                        output.Seek(0);
                        using (var reader = new DataReader(output)) {
                            size += (long)output.Size;
                            if (size > 24000000) return 1;
                            var read = reader.LoadAsync((uint)output.Size); Finish(read);
                            var bytes = new byte[read.GetResults()]; reader.ReadBytes(bytes);
                            images.Add("\"" + Convert.ToBase64String(bytes) + "\"");
                            reader.DetachStream();
                        }
                    }
                }
                Console.Write("{\"pages\":" + pdf.PageCount + ",\"images\":[" + String.Join(",", images) + "]}");
            }
            return 0;
        } catch (Exception) { return 1; }
    }
}
