using System.Text;
using System.Text.Json;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using MiniMobile.Controllers;
using MiniMobile.Data;
using MiniMobile.Services;
using Xunit;

namespace MiniMobile.Tests;

public class ExportTests
{
    private static (AppDbContext db, IMobileExportService svc, SqliteConnection conn) NewExportSvc()
    {
        var conn = new SqliteConnection("DataSource=:memory:");
        conn.Open();
        var opt = new DbContextOptionsBuilder<AppDbContext>().UseSqlite(conn).Options;
        var db = new AppDbContext(opt);
        Seeder.Initialize(db);
        return (db, new MobileExportService(db), conn);
    }

    [Fact]
    public async Task ExportExcel_ReturnsValidXlsxWithMobileSheets()
    {
        var (db, svc, conn) = NewExportSvc();
        using (conn)
        await using (db)
        {
            var bytes = await svc.ExportExcelAsync();
            Assert.True(bytes.Length > 100);
            Assert.Equal(new byte[] { 0x50, 0x4B, 0x03, 0x04 }, bytes[..4]);

            using var wb = new XLWorkbook(new MemoryStream(bytes));
            Assert.True(wb.Worksheets.Contains("Lịch hẹn Mobile"));
            Assert.True(wb.Worksheets.Contains("Hội viên"));
            Assert.True(wb.Worksheets.Contains("Thẻ hội viên"));
            Assert.True(wb.Worksheets.Contains("Theo dõi RO - Xe"));
        }
    }

    [Fact]
    public async Task ExportPdf_ReturnsValidPdfHeader()
    {
        var (db, svc, conn) = NewExportSvc();
        using (conn)
        await using (db)
        {
            var bytes = await svc.ExportPdfAsync();
            Assert.True(bytes.Length > 500);
            Assert.Equal("%PDF-", Encoding.ASCII.GetString(bytes, 0, 5));
        }
    }

    [Fact]
    public void ExportTable_ExcelAndPdfEndpoints_ProduceValidFiles()
    {
        var (db, svc, conn) = NewExportSvc();
        using (conn)
        using (db)
        {
            var ctrl = new ExportController(svc);
            var rowsJson = JsonSerializer.Deserialize<List<JsonElement>>("""
                [
                  {"AppNo":"APP-001","CustomerName":"Nguyễn Văn A","PlateNo":"30H-123.45"},
                  {"AppNo":"APP-002","CustomerName":"Trần Thị B","PlateNo":"51K-678.90"}
                ]
                """)!;
            var req = new TableExportRequest
            {
                Title = "Danh sách Lịch hẹn",
                Subtitle = "Kiểm thử xuất bảng",
                FileName = "test-table",
                Columns =
                [
                    new TableColumnDto { Key = "AppNo", Label = "Số phiếu" },
                    new TableColumnDto { Key = "CustomerName", Label = "Khách hàng" },
                    new TableColumnDto { Key = "PlateNo", Label = "Biển số" }
                ],
                Rows = rowsJson
            };

            var xlsxRes = Assert.IsType<FileContentResult>(ctrl.ExportTableExcel(req));
            Assert.Equal(new byte[] { 0x50, 0x4B, 0x03, 0x04 }, xlsxRes.FileContents[..4]);
            using var wb = new XLWorkbook(new MemoryStream(xlsxRes.FileContents));
            Assert.Equal("APP-001", wb.Worksheets.First().Cell(2, 1).GetString());

            var pdfRes = Assert.IsType<FileContentResult>(ctrl.ExportTablePdf(req));
            Assert.Equal("%PDF-", Encoding.ASCII.GetString(pdfRes.FileContents, 0, 5));
        }
    }
}
