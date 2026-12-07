using System.Text.Json;
using ClosedXML.Excel;
using Microsoft.EntityFrameworkCore;
using MiniMobile.Data;
using MiniMobile.Models;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace MiniMobile.Services;

public sealed class TableColumnDto
{
    public string Key { get; set; } = "";
    public string Label { get; set; } = "";
    public string? Align { get; set; }
}

public sealed class TableExportRequest
{
    public string? Title { get; set; }
    public string? Subtitle { get; set; }
    public string? FileName { get; set; }
    public List<TableColumnDto> Columns { get; set; } = [];
    public List<string> Headers { get; set; } = [];
    public List<JsonElement> Rows { get; set; } = [];
}

public interface IMobileExportService
{
    Task<byte[]> ExportExcelAsync();
    Task<byte[]> ExportPdfAsync();
    byte[] ExportTableExcel(TableExportRequest req);
    byte[] ExportTablePdf(TableExportRequest req);
}

public sealed class MobileExportService(AppDbContext db) : IMobileExportService
{
    private static readonly string PdfFont = OperatingSystem.IsLinux() ? "DejaVu Sans" : "Arial";
    private const string TealHex = "#0F766E";

    static MobileExportService()
    {
        QuestPDF.Settings.License = LicenseType.Community;
    }

    public async Task<byte[]> ExportExcelAsync()
    {
        var apps = await db.SerApps.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync();
        var regs = await db.ReqMemberRegisters.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync();
        var cards = await db.CrdCards.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync();
        var ros = await db.SerRos.AsNoTracking().OrderByDescending(x => x.RoNumericId).ToListAsync();
        var deals = await db.DlsDealCustomers.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync();
        var claims = await db.SerWarrantyClaims.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync();

        using var wb = new XLWorkbook();

        // 1. Lịch hẹn Mobile
        var wsApp = wb.Worksheets.Add("Lịch hẹn Mobile");
        WriteHeader(wsApp,
            ["STT", "Số phiếu hẹn", "Trạng thái", "Nguồn", "Khách hàng", "SĐT", "Biển số", "Dòng xe", "Ngày hẹn", "Giờ hẹn", "Cố vấn DV", "Đại lý", "Yêu cầu dịch vụ"],
            [6, 22, 16, 13, 24, 14, 14, 16, 20, 10, 20, 13, 30]);
        for (int i = 0; i < apps.Count; i++)
        {
            var a = apps[i];
            var r = i + 2;
            wsApp.Cell(r, 1).Value = i + 1;
            wsApp.Cell(r, 2).Value = a.AppNo;
            wsApp.Cell(r, 3).Value = a.AppStatus == "2" ? "Đã xác nhận" : a.AppStatus == "1" ? "Chờ xác nhận" : "Đã hủy";
            wsApp.Cell(r, 4).Value = a.Source;
            wsApp.Cell(r, 5).Value = a.CustomerName ?? "";
            wsApp.Cell(r, 6).Value = a.CustomerMobile ?? "";
            wsApp.Cell(r, 7).Value = a.PlateNo ?? "";
            wsApp.Cell(r, 8).Value = a.ModelName ?? a.ModelCode ?? "";
            wsApp.Cell(r, 9).Value = a.AppDateTime ?? "";
            wsApp.Cell(r, 10).Value = a.AppTime ?? "";
            wsApp.Cell(r, 11).Value = a.CVDVName ?? a.CVDVCode ?? "";
            wsApp.Cell(r, 12).Value = a.DealerCode ?? "";
            wsApp.Cell(r, 13).Value = a.CusRequest ?? "";
        }

        // 2. Đăng ký Hội viên & Thẻ
        var wsMem = wb.Worksheets.Add("Hội viên");
        WriteHeader(wsMem,
            ["STT", "Mã hồ sơ", "Trạng thái", "Sync DMS", "Khách hàng", "SĐT", "Biển số", "VIN", "Dòng xe", "Đại lý ĐK", "Ngày ĐK", "Mã thẻ / HV"],
            [6, 22, 14, 14, 24, 14, 14, 20, 18, 14, 14, 20]);
        for (int i = 0; i < regs.Count; i++)
        {
            var m = regs[i];
            var r = i + 2;
            wsMem.Cell(r, 1).Value = i + 1;
            wsMem.Cell(r, 2).Value = m.ReqMemberRegisterCodeSys;
            wsMem.Cell(r, 3).Value = m.ReqMemberRegisterStatus ?? "PENDING";
            wsMem.Cell(r, 4).Value = m.FlagIsSyncDMS == "1" ? "Đã đồng bộ" : "Chưa sync";
            wsMem.Cell(r, 5).Value = m.CustomerName ?? "";
            wsMem.Cell(r, 6).Value = m.CustomerPhoneNo ?? "";
            wsMem.Cell(r, 7).Value = m.CarNo ?? "";
            wsMem.Cell(r, 8).Value = m.VIN ?? "";
            wsMem.Cell(r, 9).Value = m.ModelName ?? "";
            wsMem.Cell(r, 10).Value = m.DLCodeRegis ?? "";
            wsMem.Cell(r, 11).Value = m.RegisterDate ?? "";
            wsMem.Cell(r, 12).Value = !string.IsNullOrWhiteSpace(m.CardNo) ? m.CardNo : (m.MemberNo ?? "—");
        }

        // 3. Thẻ Hội viên Loyalty
        var wsCard = wb.Worksheets.Add("Thẻ hội viên");
        WriteHeader(wsCard,
            ["STT", "Mã hội viên", "Số thẻ", "Hạng thẻ", "Khách hàng", "SĐT", "Biển số", "Điểm khả dụng", "Tổng điểm", "Tích lũy (VNĐ)", "Đại lý", "Hiệu lực đến"],
            [6, 16, 20, 16, 24, 14, 14, 15, 14, 18, 14, 14]);
        for (int i = 0; i < cards.Count; i++)
        {
            var c = cards[i];
            var r = i + 2;
            wsCard.Cell(r, 1).Value = i + 1;
            wsCard.Cell(r, 2).Value = c.MemberNo;
            wsCard.Cell(r, 3).Value = c.CardNo;
            wsCard.Cell(r, 4).Value = c.CardTypeName ?? c.CardType ?? "";
            wsCard.Cell(r, 5).Value = c.CustomerName ?? "";
            wsCard.Cell(r, 6).Value = c.CustomerMobile ?? "";
            wsCard.Cell(r, 7).Value = c.PlateNo ?? "";
            wsCard.Cell(r, 8).Value = c.PointAvail;
            wsCard.Cell(r, 8).Style.NumberFormat.Format = "#,##0";
            wsCard.Cell(r, 9).Value = c.PointTotal;
            wsCard.Cell(r, 9).Style.NumberFormat.Format = "#,##0";
            wsCard.Cell(r, 10).Value = c.TotalAmountMember;
            wsCard.Cell(r, 10).Style.NumberFormat.Format = "#,##0";
            wsCard.Cell(r, 11).Value = c.DealerCode ?? "";
            wsCard.Cell(r, 12).Value = c.EffDateEnd ?? "";
        }

        // 4. Theo dõi RO / Xe
        var wsRo = wb.Worksheets.Add("Theo dõi RO - Xe");
        WriteHeader(wsRo,
            ["STT", "ROID", "Số lệnh RO", "Trạng thái", "Khách hàng", "SĐT", "Biển số", "VIN", "Dòng xe", "Đại lý", "Tiếp nhận", "Nhắc bảo dưỡng", "Phí KH (sau VAT)", "Yêu cầu"],
            [6, 10, 22, 18, 24, 14, 14, 20, 16, 13, 20, 18, 18, 28]);
        for (int i = 0; i < ros.Count; i++)
        {
            var x = ros[i];
            var r = i + 2;
            var fee = Math.Round(HtcMobileGuards.CalcCustomerServiceFee(x), 0);
            wsRo.Cell(r, 1).Value = i + 1;
            wsRo.Cell(r, 2).Value = x.ROID;
            wsRo.Cell(r, 3).Value = x.RONo;
            wsRo.Cell(r, 4).Value = $"{x.StatusCode} · {HtcMobileGuards.MapSerRoStatusName(x.StatusCode)}";
            wsRo.Cell(r, 5).Value = x.CustomerName ?? "";
            wsRo.Cell(r, 6).Value = x.CustomerMobile ?? "";
            wsRo.Cell(r, 7).Value = x.PlateNo ?? "";
            wsRo.Cell(r, 8).Value = x.VIN ?? "";
            wsRo.Cell(r, 9).Value = x.ModelName ?? x.ModelCode ?? "";
            wsRo.Cell(r, 10).Value = x.DealerCode ?? "";
            wsRo.Cell(r, 11).Value = x.CheckInDateTime ?? "";
            wsRo.Cell(r, 12).Value = x.ReminderMaintanceDate ?? "";
            wsRo.Cell(r, 13).Value = fee;
            wsRo.Cell(r, 13).Style.NumberFormat.Format = "#,##0";
            wsRo.Cell(r, 14).Value = x.CusRequest ?? "";
        }

        // 5. Hợp đồng bán xe & Bảo hành
        var wsDeal = wb.Worksheets.Add("HĐ Xe & Bảo hành");
        WriteHeader(wsDeal,
            ["Loại hồ sơ", "Mã số", "Khách hàng", "SĐT", "Biển số", "VIN", "Dòng xe", "Đại lý", "Ngày / Trạng thái", "Giá trị / Mô tả"],
            [16, 20, 24, 14, 14, 20, 18, 14, 18, 30]);
        int dr = 2;
        foreach (var d in deals)
        {
            wsDeal.Cell(dr, 1).Value = "HĐ Bán xe";
            wsDeal.Cell(dr, 2).Value = d.DealNo;
            wsDeal.Cell(dr, 3).Value = d.CustomerName ?? "";
            wsDeal.Cell(dr, 4).Value = d.CustomerMobile ?? "";
            wsDeal.Cell(dr, 5).Value = d.PlateNo ?? "";
            wsDeal.Cell(dr, 6).Value = d.VIN ?? "";
            wsDeal.Cell(dr, 7).Value = d.ModelName ?? d.ModelCode ?? "";
            wsDeal.Cell(dr, 8).Value = d.DealerCode ?? "";
            wsDeal.Cell(dr, 9).Value = d.DealDate ?? "";
            wsDeal.Cell(dr, 10).Value = d.CustomerAddress ?? "";
            dr++;
        }
        foreach (var cl in claims)
        {
            wsDeal.Cell(dr, 1).Value = cl.ClaimType == "INSURANCE" ? "Bảo hiểm" : "Bảo hành";
            wsDeal.Cell(dr, 2).Value = cl.ClaimNo;
            wsDeal.Cell(dr, 3).Value = cl.CustomerName ?? "";
            wsDeal.Cell(dr, 4).Value = cl.CustomerMobile ?? "";
            wsDeal.Cell(dr, 5).Value = cl.PlateNo ?? "";
            wsDeal.Cell(dr, 6).Value = cl.VIN ?? "";
            wsDeal.Cell(dr, 7).Value = cl.ModelCode ?? "";
            wsDeal.Cell(dr, 8).Value = cl.DealerCode ?? "";
            wsDeal.Cell(dr, 9).Value = cl.Status;
            wsDeal.Cell(dr, 10).Value = $"{cl.ClaimAmount:N0} đ · {cl.IssueDescription}";
            dr++;
        }

        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ms.ToArray();
    }

    public async Task<byte[]> ExportPdfAsync()
    {
        var apps = await db.SerApps.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync();
        var regs = await db.ReqMemberRegisters.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync();
        var cards = await db.CrdCards.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync();
        var ros = await db.SerRos.AsNoTracking().OrderByDescending(x => x.RoNumericId).ToListAsync();
        var dealsCount = await db.DlsDealCustomers.AsNoTracking().CountAsync();

        var totalRoRevenue = ros.Sum(HtcMobileGuards.CalcCustomerServiceFee);
        var totalPointsAvail = cards.Sum(c => c.PointAvail);

        var doc = Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4);
                page.Margin(24);
                page.DefaultTextStyle(x => x.FontFamily(PdfFont).FontSize(8.8f).FontColor("#0F172A"));

                page.Header().Column(col =>
                {
                    col.Item().Row(row =>
                    {
                        row.RelativeItem().Column(c =>
                        {
                            c.Item().Text("HYUNDAI ME · CỔNG MOBILE KHÁCH HÀNG & DỊCH VỤ").Bold().FontSize(9.5f).FontColor(TealHex);
                            c.Item().Text("BÁO CÁO CỔNG MOBILE KHÁCH HÀNG & DỊCH VỤ").Bold().FontSize(14.5f);
                        });
                        row.ConstantItem(150).AlignRight().Column(c =>
                        {
                            c.Item().Text($"Ngày xuất: {DateTime.Now:dd/MM/yyyy HH:mm}").FontSize(8).FontColor(Colors.Grey.Darken1);
                            c.Item().Text($"HĐ bán xe: {dealsCount}").FontSize(8).FontColor(Colors.Grey.Darken1);
                        });
                    });
                    col.Item().PaddingTop(6).LineHorizontal(1.5f).LineColor(TealHex);
                });

                page.Content().PaddingVertical(10).Column(col =>
                {
                    col.Spacing(12);

                    col.Item().Row(row =>
                    {
                        row.Spacing(8);
                        KpiBox(row.RelativeItem(), "Lịch hẹn Mobile", $"{apps.Count}", $"Chờ XN: {apps.Count(x => x.AppStatus == "1")} · Đã XN: {apps.Count(x => x.AppStatus == "2")}");
                        KpiBox(row.RelativeItem(), "Đăng ký Hội viên", $"{regs.Count}", $"Chờ duyệt: {regs.Count(x => x.ReqMemberRegisterStatus == "PENDING")}");
                        KpiBox(row.RelativeItem(), "Thẻ Hội viên", $"{cards.Count}", $"Điểm khả dụng: {totalPointsAvail:N0}");
                        KpiBox(row.RelativeItem(), "Lệnh sửa chữa RO", $"{ros.Count}", $"Doanh thu: {totalRoRevenue:N0} đ");
                    });

                    col.Item().Text($"1. Lịch hẹn Dịch vụ Mobile ({apps.Count} phiếu)").Bold().FontSize(10.5f).FontColor(TealHex);
                    col.Item().Table(table =>
                    {
                        table.ColumnsDefinition(c =>
                        {
                            c.ConstantColumn(100);
                            c.RelativeColumn(1.5f);
                            c.ConstantColumn(68);
                            c.ConstantColumn(62);
                            c.ConstantColumn(86);
                            c.ConstantColumn(68);
                        });
                        table.Header(h =>
                        {
                            PdfHeaderCell(h, "Số phiếu");
                            PdfHeaderCell(h, "Khách hàng");
                            PdfHeaderCell(h, "Biển số");
                            PdfHeaderCell(h, "Dòng xe");
                            PdfHeaderCell(h, "Ngày hẹn");
                            PdfHeaderCell(h, "Trạng thái");
                        });
                        foreach (var (a, i) in apps.Take(25).Select((x, idx) => (x, idx)))
                        {
                            var bg = i % 2 == 1 ? "#F8FAFC" : "#FFFFFF";
                            PdfBodyCell(table, a.AppNo, bg, false, true);
                            PdfBodyCell(table, a.CustomerName ?? "—", bg);
                            PdfBodyCell(table, a.PlateNo ?? "—", bg);
                            PdfBodyCell(table, a.ModelCode ?? "—", bg);
                            PdfBodyCell(table, a.AppDateTime ?? "—", bg);
                            PdfBodyCell(table, a.AppStatus == "2" ? "Đã XN" : a.AppStatus == "1" ? "Chờ XN" : "Đã hủy", bg);
                        }
                    });

                    col.Item().Text($"2. Hồ sơ Hội viên & Thẻ Loyalty ({cards.Count} thẻ · {regs.Count} đăng ký)").Bold().FontSize(10.5f).FontColor(TealHex);
                    col.Item().Table(table =>
                    {
                        table.ColumnsDefinition(c =>
                        {
                            c.ConstantColumn(96);
                            c.RelativeColumn(1.5f);
                            c.ConstantColumn(66);
                            c.ConstantColumn(74);
                            c.ConstantColumn(64);
                            c.ConstantColumn(84);
                        });
                        table.Header(h =>
                        {
                            PdfHeaderCell(h, "Số thẻ");
                            PdfHeaderCell(h, "Hội viên");
                            PdfHeaderCell(h, "Biển số");
                            PdfHeaderCell(h, "Hạng thẻ");
                            PdfHeaderCell(h, "Điểm KD", true);
                            PdfHeaderCell(h, "Tích lũy (VNĐ)", true);
                        });
                        foreach (var (c, i) in cards.Take(25).Select((x, idx) => (x, idx)))
                        {
                            var bg = i % 2 == 1 ? "#F8FAFC" : "#FFFFFF";
                            PdfBodyCell(table, c.CardNo, bg, false, true);
                            PdfBodyCell(table, c.CustomerName ?? "—", bg);
                            PdfBodyCell(table, c.PlateNo ?? "—", bg);
                            PdfBodyCell(table, c.CardTypeName ?? c.CardType ?? "—", bg);
                            PdfBodyCell(table, c.PointAvail.ToString("N0"), bg, true);
                            PdfBodyCell(table, c.TotalAmountMember.ToString("N0"), bg, true);
                        }
                    });

                    col.Item().Text($"3. Theo dõi Lệnh sửa chữa RO & Xe ({ros.Count} lệnh)").Bold().FontSize(10.5f).FontColor(TealHex);
                    col.Item().Table(table =>
                    {
                        table.ColumnsDefinition(c =>
                        {
                            c.ConstantColumn(104);
                            c.RelativeColumn(1.5f);
                            c.ConstantColumn(66);
                            c.ConstantColumn(58);
                            c.ConstantColumn(82);
                            c.ConstantColumn(82);
                        });
                        table.Header(h =>
                        {
                            PdfHeaderCell(h, "Số RO");
                            PdfHeaderCell(h, "Khách hàng");
                            PdfHeaderCell(h, "Biển số");
                            PdfHeaderCell(h, "Đại lý");
                            PdfHeaderCell(h, "Trạng thái");
                            PdfHeaderCell(h, "Phí KH (VNĐ)", true);
                        });
                        foreach (var (r, i) in ros.Take(30).Select((x, idx) => (x, idx)))
                        {
                            var bg = i % 2 == 1 ? "#F8FAFC" : "#FFFFFF";
                            var fee = Math.Round(HtcMobileGuards.CalcCustomerServiceFee(r), 0);
                            PdfBodyCell(table, r.RONo, bg, false, true);
                            PdfBodyCell(table, r.CustomerName ?? "—", bg);
                            PdfBodyCell(table, r.PlateNo ?? "—", bg);
                            PdfBodyCell(table, r.DealerCode ?? "—", bg);
                            PdfBodyCell(table, $"{r.StatusCode} ({HtcMobileGuards.MapSerRoStatusName(r.StatusCode)})", bg);
                            PdfBodyCell(table, $"{fee:N0}", bg, true);
                        }
                    });
                });

                page.Footer().Row(row =>
                {
                    row.RelativeItem().Text("MiniMobile · Hyundai Me Service & Loyalty Portal").FontSize(8).FontColor(Colors.Grey.Darken1);
                    row.RelativeItem().AlignRight().Text(x =>
                    {
                        x.Span("Trang ").FontSize(8);
                        x.CurrentPageNumber().FontSize(8);
                        x.Span(" / ").FontSize(8);
                        x.TotalPages().FontSize(8);
                    });
                });
            });
        });

        return doc.GeneratePdf();
    }

    public byte[] ExportTableExcel(TableExportRequest req)
    {
        var (cols, matrix) = NormalizeTable(req);
        var sheetName = SanitizeSheetName(req.Title ?? "Dữ liệu");

        using var wb = new XLWorkbook();
        var ws = wb.Worksheets.Add(sheetName);

        var widths = new double[cols.Count];
        for (int c = 0; c < cols.Count; c++)
        {
            var maxLen = cols[c].Label.Length;
            foreach (var row in matrix)
                maxLen = Math.Max(maxLen, row[c].Length);
            widths[c] = Math.Clamp(maxLen + 4, 12, 42);
        }

        WriteHeader(ws, cols.Select(c => c.Label).ToArray(), widths);
        for (int r = 0; r < matrix.Count; r++)
        {
            for (int c = 0; c < cols.Count; c++)
            {
                var cell = ws.Cell(r + 2, c + 1);
                var val = matrix[r][c];
                if (decimal.TryParse(val, System.Globalization.NumberStyles.Number, System.Globalization.CultureInfo.InvariantCulture, out var num) &&
                    !val.StartsWith('0') && val.Length <= 15)
                {
                    cell.Value = num;
                }
                else
                {
                    cell.Value = val;
                }
            }
        }

        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return ms.ToArray();
    }

    public byte[] ExportTablePdf(TableExportRequest req)
    {
        var (cols, matrix) = NormalizeTable(req);
        var title = string.IsNullOrWhiteSpace(req.Title) ? "BÁO CÁO DỮ LIỆU MOBILE PORTAL" : req.Title.Trim();
        var subtitle = req.Subtitle?.Trim() ?? $"Tổng số {matrix.Count} dòng dữ liệu";
        var landscape = cols.Count > 6;

        var doc = Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(landscape ? PageSizes.A4.Landscape() : PageSizes.A4);
                page.Margin(22);
                page.DefaultTextStyle(x => x.FontFamily(PdfFont).FontSize(8.5f).FontColor("#0F172A"));

                page.Header().Column(col =>
                {
                    col.Item().Row(row =>
                    {
                        row.RelativeItem().Column(c =>
                        {
                            c.Item().Text("MINIMOBILE · BÁO CÁO TRÍCH XUẤT BẢNG").Bold().FontSize(9).FontColor(TealHex);
                            c.Item().Text(title.ToUpperInvariant()).Bold().FontSize(13.5f);
                            c.Item().Text(subtitle).FontSize(8.5f).FontColor(Colors.Grey.Darken1);
                        });
                        row.ConstantItem(140).AlignRight().Text($"Ngày xuất: {DateTime.Now:dd/MM/yyyy HH:mm}").FontSize(8).FontColor(Colors.Grey.Darken1);
                    });
                    col.Item().PaddingTop(6).LineHorizontal(1.5f).LineColor(TealHex);
                });

                page.Content().PaddingVertical(10).Table(table =>
                {
                    table.ColumnsDefinition(c =>
                    {
                        foreach (var colDef in cols)
                            c.RelativeColumn(1);
                    });
                    table.Header(h =>
                    {
                        foreach (var colDef in cols)
                            PdfHeaderCell(h, colDef.Label, string.Equals(colDef.Align, "right", StringComparison.OrdinalIgnoreCase));
                    });

                    if (matrix.Count == 0)
                    {
                        table.Cell().ColumnSpan((uint)cols.Count).Padding(12).AlignCenter().Text("Không có dữ liệu.");
                    }
                    else
                    {
                        for (int r = 0; r < matrix.Count; r++)
                        {
                            var bg = r % 2 == 1 ? "#F8FAFC" : "#FFFFFF";
                            for (int c = 0; c < cols.Count; c++)
                            {
                                var right = string.Equals(cols[c].Align, "right", StringComparison.OrdinalIgnoreCase);
                                PdfBodyCell(table, matrix[r][c], bg, right);
                            }
                        }
                    }
                });

                page.Footer().Row(row =>
                {
                    row.RelativeItem().Text($"MiniMobile · {title}").FontSize(8).FontColor(Colors.Grey.Darken1);
                    row.RelativeItem().AlignRight().Text(x =>
                    {
                        x.Span("Trang ").FontSize(8);
                        x.CurrentPageNumber().FontSize(8);
                        x.Span(" / ").FontSize(8);
                        x.TotalPages().FontSize(8);
                    });
                });
            });
        });

        return doc.GeneratePdf();
    }

    private static (List<TableColumnDto> Columns, List<List<string>> Matrix) NormalizeTable(TableExportRequest req)
    {
        var cols = req.Columns is { Count: > 0 }
            ? req.Columns
            : req.Headers.Select((h, idx) => new TableColumnDto { Key = idx.ToString(), Label = h }).ToList();

        if (cols.Count == 0)
            cols = [new TableColumnDto { Key = "Value", Label = "Dữ liệu" }];

        var matrix = new List<List<string>>(req.Rows.Count);
        foreach (var rowEl in req.Rows)
        {
            var rowValues = new List<string>(cols.Count);
            if (rowEl.ValueKind == JsonValueKind.Array)
            {
                var arr = rowEl.EnumerateArray().ToList();
                for (int i = 0; i < cols.Count; i++)
                    rowValues.Add(i < arr.Count ? FormatJsonCell(arr[i]) : "");
            }
            else if (rowEl.ValueKind == JsonValueKind.Object)
            {
                foreach (var col in cols)
                {
                    string val = "";
                    if (!string.IsNullOrWhiteSpace(col.Key))
                    {
                        if (rowEl.TryGetProperty(col.Key, out var prop))
                        {
                            val = FormatJsonCell(prop);
                        }
                        else
                        {
                            foreach (var p in rowEl.EnumerateObject())
                            {
                                if (string.Equals(p.Name, col.Key, StringComparison.OrdinalIgnoreCase))
                                {
                                    val = FormatJsonCell(p.Value);
                                    break;
                                }
                            }
                        }
                    }
                    rowValues.Add(val);
                }
            }
            else
            {
                rowValues.Add(FormatJsonCell(rowEl));
                while (rowValues.Count < cols.Count) rowValues.Add("");
            }
            matrix.Add(rowValues);
        }

        return (cols, matrix);
    }

    private static string FormatJsonCell(JsonElement el) => el.ValueKind switch
    {
        JsonValueKind.Null or JsonValueKind.Undefined => "",
        JsonValueKind.String => el.GetString() ?? "",
        JsonValueKind.True => "Có",
        JsonValueKind.False => "Không",
        JsonValueKind.Number => el.GetRawText(),
        _ => el.GetRawText()
    };

    private static string SanitizeSheetName(string raw)
    {
        var invalid = new[] { '\\', '/', '*', '?', ':', '[', ']' };
        var clean = new string(raw.Where(ch => !invalid.Contains(ch)).ToArray()).Trim();
        if (string.IsNullOrWhiteSpace(clean)) clean = "Sheet1";
        return clean.Length > 31 ? clean[..31] : clean;
    }

    private static void WriteHeader(IXLWorksheet ws, string[] headers, double[] widths)
    {
        for (int i = 0; i < headers.Length; i++)
        {
            var cell = ws.Cell(1, i + 1);
            cell.Value = headers[i];
            cell.Style.Fill.BackgroundColor = XLColor.FromHtml(TealHex);
            cell.Style.Font.FontColor = XLColor.White;
            cell.Style.Font.Bold = true;
            cell.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
            ws.Column(i + 1).Width = widths[i];
        }
        ws.Row(1).Height = 24;
        ws.SheetView.FreezeRows(1);
    }

    private static void KpiBox(IContainer container, string label, string value, string sub)
    {
        container.Border(1).BorderColor("#CBD5E1").Background("#F8FAFC").Padding(8).Column(c =>
        {
            c.Item().Text(label).FontSize(8).FontColor(Colors.Grey.Darken2);
            c.Item().Text(value).Bold().FontSize(12).FontColor(TealHex);
            c.Item().Text(sub).FontSize(7.5f).FontColor(Colors.Grey.Darken1);
        });
    }

    private static void PdfHeaderCell(TableCellDescriptor h, string text, bool right = false)
    {
        var cell = h.Cell().Background(TealHex).PaddingVertical(5).PaddingHorizontal(6);
        var txt = right ? cell.AlignRight().Text(text) : cell.Text(text);
        txt.Bold().FontSize(8.2f).FontColor(Colors.White);
    }

    private static void PdfBodyCell(TableDescriptor t, string text, string bg, bool right = false, bool bold = false)
    {
        var cell = t.Cell().Background(bg).BorderBottom(0.5f).BorderColor("#E2E8F0").PaddingVertical(3.5f).PaddingHorizontal(6);
        var txt = right ? cell.AlignRight().Text(text) : cell.Text(text);
        txt.FontSize(8.2f);
        if (bold) txt.Bold();
    }
}
