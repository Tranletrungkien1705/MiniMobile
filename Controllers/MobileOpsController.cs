using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MiniMobile.Data;
using MiniMobile.Models;
using MiniMobile.Services;

namespace MiniMobile.Controllers;

/// <summary>
/// API vận hành bổ trợ cho React 18 SPA MiniMobile:
///   - Dashboard KPIs tổng hợp trực tiếp từ 22 bảng SQLite
///   - Dữ liệu Popup Picker cho các mã khóa ngoại (Đại lý, Model, Khách hàng, Thẻ, Hạng thẻ, CVDV, Chương trình)
///   - CRUD + workflow đầy đủ cho Dls_DealCustomer, Ser_RO, Crd_Card, Mst_Program, HTCWeb_News
/// </summary>
[ApiController]
[Route("api/ops")]
public class MobileOpsController(AppDbContext db) : ControllerBase
{
    [HttpGet("dashboard")]
    public async Task<IActionResult> GetDashboard()
    {
        var apps = await db.SerApps.AsNoTracking().ToListAsync();
        var regs = await db.ReqMemberRegisters.AsNoTracking().ToListAsync();
        var deals = await db.DlsDealCustomers.AsNoTracking().ToListAsync();
        var ros = await db.SerRos.AsNoTracking().ToListAsync();
        var cards = await db.CrdCards.AsNoTracking().ToListAsync();
        var programs = await db.MstPrograms.AsNoTracking().ToListAsync();
        var products = await db.HtcWebProducts.AsNoTracking().ToListAsync();
        var webNews = await db.HtcWebNews.AsNoTracking().CountAsync();
        var tabNews = await db.HtcTabletNews.AsNoTracking().CountAsync();
        var txPoints = await db.CrdCardTransactions.AsNoTracking().ToListAsync();

        var totalRoRevenue = ros.Sum(r => HtcMobileGuards.CalcCustomerServiceFee(r));
        var totalPointsAvail = cards.Sum(c => c.PointAvail);

        return Ok(new
        {
            kpis = new
            {
                appTotal = apps.Count,
                appPending = apps.Count(x => x.AppStatus == "1"),
                appConfirmed = apps.Count(x => x.AppStatus == "2"),
                regTotal = regs.Count,
                regPending = regs.Count(x => x.ReqMemberRegisterStatus == "PENDING"),
                regApproved = regs.Count(x => x.ReqMemberRegisterStatus is "APPROVE" or "FINISH"),
                regUnsynced = regs.Count(x => x.FlagIsSyncDMS != "1"),
                dealCount = deals.Count,
                roTotal = ros.Count,
                roInProgress = ros.Count(x => x.StatusCode is "CRE" or "PRT" or "HRO" or "INGA" or "RPRD" or "CEND"),
                roFinished = ros.Count(x => x.StatusCode == "FNS"),
                roRevenue = Math.Round(totalRoRevenue, 0),
                cardCount = cards.Count,
                pointsAvailTotal = totalPointsAvail,
                programActiveCount = programs.Count(x => x.FlagActive == "1"),
                carModelCount = products.Count,
                newsCount = webNews + tabNews,
                txCount = txPoints.Count
            },
            pendingApps = apps.Where(x => x.AppStatus == "1").OrderByDescending(x => x.Id).Take(8).ToList(),
            pendingRegs = regs.Where(x => x.ReqMemberRegisterStatus == "PENDING" || x.FlagIsSyncDMS != "1")
                .OrderByDescending(x => x.Id).Take(8).ToList(),
            recentRos = ros.OrderByDescending(x => x.RoNumericId).Take(6).Select(r => new
            {
                r.ROID,
                r.RONo,
                r.CustomerName,
                r.PlateNo,
                r.ModelCode,
                r.DealerCode,
                r.StatusCode,
                StatusName = HtcMobileGuards.MapSerRoStatusName(r.StatusCode),
                r.ReminderMaintanceDate,
                Fee = Math.Round(HtcMobileGuards.CalcCustomerServiceFee(r), 0)
            }).ToList()
        });
    }

    [HttpGet("pickers")]
    public async Task<IActionResult> GetPickers()
    {
        var products = await db.HtcWebProducts.AsNoTracking().OrderBy(x => x.Id).ToListAsync();
        var versions = await db.HtcWebVersions.AsNoTracking().ToListAsync();
        var deals = await db.DlsDealCustomers.AsNoTracking().ToListAsync();
        var cards = await db.CrdCards.AsNoTracking().ToListAsync();
        var cardTypes = await db.MstCardTypes.AsNoTracking().OrderBy(x => x.Id).ToListAsync();
        var programs = await db.MstPrograms.AsNoTracking().OrderBy(x => x.Id).ToListAsync();

        var dealers = new List<object>
        {
            new { DealerCode = "HTC.HN01", DealerName = "Hyundai Giải Phóng (Hà Nội)", ProvinceName = "Hà Nội", Phone = "024-3681-3968" },
            new { DealerCode = "HTC.HN02", DealerName = "Hyundai Cầu Giấy (Hà Nội)", ProvinceName = "Hà Nội", Phone = "024-3768-9999" },
            new { DealerCode = "HTC.HCM01", DealerName = "Hyundai Thành Công Đông Sài Gòn (TP.HCM)", ProvinceName = "TP. Hồ Chí Minh", Phone = "028-3740-6666" },
            new { DealerCode = "HTC.DN01", DealerName = "Hyundai Sông Hàn (Đà Nẵng)", ProvinceName = "Đà Nẵng", Phone = "0236-378-3888" },
            new { DealerCode = "HTC.HP01", DealerName = "Hyundai Hải Phòng", ProvinceName = "Hải Phòng", Phone = "0225-374-2666" }
        };

        var models = products.Select(p =>
        {
            var basePrice = versions.Where(v => v.CarId == p.Id).Select(v => v.Price).DefaultIfEmpty(0m).Min();
            return new
            {
                p.Id,
                p.ModelCode,
                ModelName = p.Name,
                p.CategoryName,
                p.Slogan,
                MinPrice = basePrice
            };
        }).ToList();

        var customerMap = new Dictionary<string, object>(StringComparer.OrdinalIgnoreCase);
        foreach (var c in cards)
        {
            var key = $"{c.CustomerCode}|{c.PlateNo}";
            if (!customerMap.ContainsKey(key))
            {
                customerMap[key] = new
                {
                    c.CustomerCode,
                    c.CustomerName,
                    c.CustomerMobile,
                    c.CustomerIDCardNo,
                    c.CustomerAddress,
                    c.CustomerGender,
                    c.PlateNo,
                    c.VIN,
                    c.TradeMarkCode,
                    c.ModelCode,
                    c.ModelName,
                    c.DealerCode,
                    c.MemberNo,
                    c.CardNo,
                    c.CardType
                };
            }
        }
        foreach (var d in deals)
        {
            var key = $"{d.CustomerCode}|{d.PlateNo}";
            if (!customerMap.ContainsKey(key))
            {
                customerMap[key] = new
                {
                    d.CustomerCode,
                    d.CustomerName,
                    d.CustomerMobile,
                    d.CustomerIDCardNo,
                    d.CustomerAddress,
                    d.CustomerGender,
                    d.PlateNo,
                    d.VIN,
                    d.TradeMarkCode,
                    d.ModelCode,
                    d.ModelName,
                    d.DealerCode,
                    MemberNo = (string?)null,
                    CardNo = (string?)null,
                    CardType = (string?)null
                };
            }
        }

        var cvdvs = new[]
        {
            new { CVDVCode = "CVDV01", CVDVName = "Trần Minh Tuấn", DealerCode = "HTC.HN01", Specialty = "Bảo dưỡng nhanh & Động cơ" },
            new { CVDVCode = "CVDV02", CVDVName = "Phạm Quốc Huy", DealerCode = "HTC.HCM01", Specialty = "Đồng sơn & Bảo hiểm" },
            new { CVDVCode = "CVDV03", CVDVName = "Nguyễn Hoàng Nam", DealerCode = "HTC.HN02", Specialty = "Điện - Hybrid & Chẩn đoán" }
        };

        return Ok(new
        {
            dealers,
            models,
            customers = customerMap.Values.ToList(),
            cardTypes,
            programs,
            cvdvs
        });
    }

    // ==================== 1. Dls_DealCustomer (Khách hàng mua xe) ====================
    [HttpGet("deals")]
    public async Task<IActionResult> ListDeals([FromQuery] string? q = null)
    {
        var items = await db.DlsDealCustomers.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync();
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim();
            items = items.Where(x =>
                x.DealNo.Contains(term, StringComparison.OrdinalIgnoreCase)
                || (x.CustomerName != null && x.CustomerName.Contains(term, StringComparison.OrdinalIgnoreCase))
                || (x.PlateNo != null && x.PlateNo.Contains(term, StringComparison.OrdinalIgnoreCase))
                || (x.VIN != null && x.VIN.Contains(term, StringComparison.OrdinalIgnoreCase))
                || (x.ModelCode != null && x.ModelCode.Contains(term, StringComparison.OrdinalIgnoreCase))).ToList();
        }
        return Ok(new { itemCount = items.Count, items });
    }

    [HttpPost("deals")]
    public async Task<IActionResult> CreateDeal([FromBody] DlsDealCustomerEntity? input)
    {
        if (input == null || string.IsNullOrWhiteSpace(input.CustomerName) || string.IsNullOrWhiteSpace(input.ModelCode))
            return BadRequest(new { error = "Cần nhập Tên khách hàng và Model xe." });

        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        var count = await db.DlsDealCustomers.CountAsync() + 1;
        var entity = new DlsDealCustomerEntity
        {
            DealNo = string.IsNullOrWhiteSpace(input.DealNo) ? $"DL{DateTime.Now:yyyyMM}{count:D3}" : input.DealNo.Trim(),
            CustomerCode = string.IsNullOrWhiteSpace(input.CustomerCode) ? $"CUS{1000 + count}" : input.CustomerCode.Trim(),
            CustomerName = input.CustomerName.Trim(),
            CustomerMobile = input.CustomerMobile?.Trim(),
            DealDate = string.IsNullOrWhiteSpace(input.DealDate) ? DateTime.Now.ToString("yyyy-MM-dd") : input.DealDate.Trim(),
            CustomerIDCardNo = input.CustomerIDCardNo?.Trim(),
            CustomerGender = string.IsNullOrWhiteSpace(input.CustomerGender) ? "M" : input.CustomerGender.Trim(),
            CustomerAddress = input.CustomerAddress?.Trim(),
            PlateNo = input.PlateNo?.Trim(),
            VIN = input.VIN?.Trim(),
            TradeMarkCode = string.IsNullOrWhiteSpace(input.TradeMarkCode) ? "HYUNDAI" : input.TradeMarkCode.Trim(),
            ModelCode = input.ModelCode.Trim().ToUpperInvariant(),
            ModelName = string.IsNullOrWhiteSpace(input.ModelName) ? input.ModelCode.Trim() : input.ModelName.Trim(),
            DealerCode = string.IsNullOrWhiteSpace(input.DealerCode) ? "HTC.HN01" : input.DealerCode.Trim(),
            CreateDateTime = now,
            LogLUDateTime = now
        };
        db.DlsDealCustomers.Add(entity);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã tạo hợp đồng mua xe", item = entity });
    }

    [HttpPut("deals/{id:int}")]
    public async Task<IActionResult> UpdateDeal(int id, [FromBody] DlsDealCustomerEntity? input)
    {
        var row = await db.DlsDealCustomers.FirstOrDefaultAsync(x => x.Id == id);
        if (row == null) return NotFound(new { error = $"Không tìm thấy hợp đồng #{id}" });
        if (input == null) return BadRequest(new { error = "Dữ liệu trống." });

        row.CustomerName = input.CustomerName?.Trim() ?? row.CustomerName;
        row.CustomerMobile = input.CustomerMobile?.Trim() ?? row.CustomerMobile;
        row.CustomerIDCardNo = input.CustomerIDCardNo?.Trim() ?? row.CustomerIDCardNo;
        row.CustomerAddress = input.CustomerAddress?.Trim() ?? row.CustomerAddress;
        row.PlateNo = input.PlateNo?.Trim() ?? row.PlateNo;
        row.VIN = input.VIN?.Trim() ?? row.VIN;
        row.ModelCode = input.ModelCode?.Trim() ?? row.ModelCode;
        row.ModelName = input.ModelName?.Trim() ?? row.ModelName;
        row.DealerCode = input.DealerCode?.Trim() ?? row.DealerCode;
        row.DealDate = input.DealDate?.Trim() ?? row.DealDate;
        row.LogLUDateTime = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã cập nhật hợp đồng mua xe", item = row });
    }

    [HttpDelete("deals/{id:int}")]
    public async Task<IActionResult> DeleteDeal(int id)
    {
        var row = await db.DlsDealCustomers.FirstOrDefaultAsync(x => x.Id == id);
        if (row == null) return NotFound(new { error = $"Không tìm thấy hợp đồng #{id}" });
        db.DlsDealCustomers.Remove(row);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã xóa hợp đồng mua xe", id });
    }

    // ==================== 2. Ser_RO (Lệnh sửa chữa & Nhắc bảo dưỡng) ====================
    [HttpGet("repair-orders")]
    public async Task<IActionResult> ListRepairOrders([FromQuery] string? q = null, [FromQuery] string? status = null)
    {
        var query = db.SerRos.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(status))
        {
            var st = status.Trim().ToUpperInvariant();
            query = query.Where(x => x.StatusCode != null && x.StatusCode.ToUpper() == st);
        }
        var items = await query.OrderByDescending(x => x.RoNumericId).ToListAsync();
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim();
            items = items.Where(x =>
                x.RONo.Contains(term, StringComparison.OrdinalIgnoreCase)
                || x.ROID.Contains(term, StringComparison.OrdinalIgnoreCase)
                || (x.CustomerName != null && x.CustomerName.Contains(term, StringComparison.OrdinalIgnoreCase))
                || (x.PlateNo != null && x.PlateNo.Contains(term, StringComparison.OrdinalIgnoreCase))
                || (x.DealerCode != null && x.DealerCode.Contains(term, StringComparison.OrdinalIgnoreCase))).ToList();
        }
        var mapped = items.Select(r => new
        {
            r.Id, r.RoNumericId, r.ROID, r.RONo, r.CustomerCode, r.CustomerName, r.CustomerMobile,
            r.PlateNo, r.VIN, r.TradeMarkCode, r.ModelCode, r.ModelName, r.DealerCode,
            r.ReminderMaintanceDate, r.CheckInDateTime, r.ActualDeliveryDate, r.PlanedDeliveryDateTime,
            r.StatusCode, StatusName = HtcMobileGuards.MapSerRoStatusName(r.StatusCode),
            r.CusRequest, r.KM, r.CreatorCode, r.Creator, r.IsReRepair, r.ROType, r.ExpenseType,
            r.Price, r.Quantity, r.Factor, r.VAT, r.InsurancePrice,
            CustomerFee = Math.Round(HtcMobileGuards.CalcCustomerServiceFee(r), 0),
            r.CreateDateTime, r.LogLUDateTime
        }).ToList();
        return Ok(new { itemCount = mapped.Count, items = mapped });
    }

    [HttpPost("repair-orders")]
    public async Task<IActionResult> CreateRepairOrder([FromBody] SerRoEntity? input)
    {
        if (input == null || string.IsNullOrWhiteSpace(input.CustomerName) || string.IsNullOrWhiteSpace(input.PlateNo))
            return BadRequest(new { error = "Cần nhập Tên khách hàng và Biển số xe." });

        var maxNum = await db.SerRos.AnyAsync() ? await db.SerRos.MaxAsync(x => x.RoNumericId) : 1000;
        var nextNum = maxNum + 1;
        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        var dealer = string.IsNullOrWhiteSpace(input.DealerCode) ? "HTC.HN01" : input.DealerCode.Trim();
        var status = HtcMobileGuards.AllowedSerRoStatuses.Contains(input.StatusCode ?? "") ? input.StatusCode! : "CRE";

        var entity = new SerRoEntity
        {
            RoNumericId = nextNum,
            ROID = nextNum.ToString(),
            RONo = string.IsNullOrWhiteSpace(input.RONo) ? $"RO-{dealer.Replace("HTC.", "")}-{DateTime.Now:yyMMdd}-{nextNum}" : input.RONo.Trim(),
            CustomerCode = string.IsNullOrWhiteSpace(input.CustomerCode) ? $"CUS{nextNum}" : input.CustomerCode.Trim(),
            CustomerName = input.CustomerName.Trim(),
            CustomerMobile = input.CustomerMobile?.Trim(),
            CustomerIDCardNo = input.CustomerIDCardNo?.Trim(),
            CustomerGender = string.IsNullOrWhiteSpace(input.CustomerGender) ? "M" : input.CustomerGender.Trim(),
            CustomerAddress = input.CustomerAddress?.Trim(),
            CarID = string.IsNullOrWhiteSpace(input.CarID) ? $"CAR{nextNum}" : input.CarID.Trim(),
            PlateNo = input.PlateNo.Trim(),
            VIN = input.VIN?.Trim(),
            TradeMarkCode = string.IsNullOrWhiteSpace(input.TradeMarkCode) ? "HYUNDAI" : input.TradeMarkCode.Trim(),
            ModelCode = input.ModelCode?.Trim() ?? "TUCSON",
            ModelName = input.ModelName?.Trim() ?? input.ModelCode?.Trim() ?? "Hyundai Tucson",
            DealerCode = dealer,
            ReminderMaintanceDate = string.IsNullOrWhiteSpace(input.ReminderMaintanceDate)
                ? DateTime.Now.AddMonths(6).ToString("yyyy-MM-dd") + " 00:00:00"
                : HtcMobileGuards.PadDTime(input.ReminderMaintanceDate),
            CheckInDateTime = string.IsNullOrWhiteSpace(input.CheckInDateTime) ? now : input.CheckInDateTime,
            ActualDeliveryDate = status == "FNS" ? now : input.ActualDeliveryDate,
            PlanedDeliveryDateTime = string.IsNullOrWhiteSpace(input.PlanedDeliveryDateTime) ? DateTime.Now.AddHours(3).ToString("yyyy-MM-dd HH:mm:ss") : input.PlanedDeliveryDateTime,
            StatusCode = status,
            FlagPause = "0",
            CusRequest = input.CusRequest?.Trim() ?? "Bảo dưỡng định kỳ",
            KM = input.KM?.Trim() ?? "10000",
            CreatorCode = string.IsNullOrWhiteSpace(input.CreatorCode) ? "CVDV01" : input.CreatorCode.Trim(),
            Creator = string.IsNullOrWhiteSpace(input.Creator) ? "Trần Minh Tuấn" : input.Creator.Trim(),
            IsReRepair = string.IsNullOrWhiteSpace(input.IsReRepair) ? "0" : input.IsReRepair.Trim(),
            ROType = HtcMobileGuards.AllowedUsedServiceRoTypes.Contains(input.ROType ?? "") ? input.ROType! : "BDD",
            ExpenseType = HtcMobileGuards.AllowedUsedServiceExpenseTypes.Contains(input.ExpenseType ?? "") ? input.ExpenseType! : "ROREPAIR",
            Price = input.Price > 0 ? input.Price : 1500000,
            Quantity = input.Quantity > 0 ? input.Quantity : 1,
            Factor = input.Factor > 0 ? input.Factor : 1,
            VAT = input.VAT >= 0 ? input.VAT : 10,
            InsurancePrice = input.InsurancePrice,
            CreateDateTime = now,
            LogLUDateTime = now,
            DeletionStatus = "0"
        };

        db.SerRos.Add(entity);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã tạo lệnh sửa chữa (Ser_RO)", item = entity });
    }

    [HttpPut("repair-orders/{roid}/status")]
    public async Task<IActionResult> UpdateRepairOrderStatus(string roid, [FromBody] StatusUpdateDto? dto)
    {
        var row = await db.SerRos.FirstOrDefaultAsync(x => x.ROID == roid);
        if (row == null) return NotFound(new { error = $"Không tìm thấy ROID={roid}" });
        var st = dto?.StatusCode?.Trim().ToUpperInvariant() ?? "";
        if (!HtcMobileGuards.AllowedSerRoStatuses.Contains(st))
            return BadRequest(new { error = $"Trạng thái {st} không hợp lệ." });

        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        row.StatusCode = st;
        if (st == "FNS") row.ActualDeliveryDate = now;
        row.LogLUDateTime = now;
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã cập nhật trạng thái RO", row.ROID, row.StatusCode, StatusName = HtcMobileGuards.MapSerRoStatusName(row.StatusCode) });
    }

    [HttpDelete("repair-orders/{roid}")]
    public async Task<IActionResult> DeleteRepairOrder(string roid)
    {
        var row = await db.SerRos.FirstOrDefaultAsync(x => x.ROID == roid);
        if (row == null) return NotFound(new { error = $"Không tìm thấy ROID={roid}" });
        db.SerRos.Remove(row);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã xóa lệnh sửa chữa", roid });
    }

    // ==================== 3. Crd_Card (Thẻ hội viên) ====================
    [HttpPost("cards")]
    public async Task<IActionResult> CreateCard([FromBody] CrdCardEntity? input)
    {
        if (input == null || string.IsNullOrWhiteSpace(input.CustomerName))
            return BadRequest(new { error = "Cần nhập Tên hội viên." });

        var count = await db.CrdCards.CountAsync() + 1;
        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        var cardType = string.IsNullOrWhiteSpace(input.CardType) ? "SILVER" : input.CardType.Trim().ToUpperInvariant();
        var cardTypeName = cardType switch
        {
            "PLATINUM" => "Hạng Bạch Kim",
            "GOLD" => "Hạng Vàng",
            _ => "Hạng Bạc"
        };

        var entity = new CrdCardEntity
        {
            MemberNo = string.IsNullOrWhiteSpace(input.MemberNo) ? $"MEM{DateTime.Now:yyyy}{count:D4}" : input.MemberNo.Trim(),
            CardNo = string.IsNullOrWhiteSpace(input.CardNo) ? $"HTC-{cardType[..Math.Min(4, cardType.Length)]}-{count:D4}" : input.CardNo.Trim(),
            CardType = cardType,
            CardTypeName = string.IsNullOrWhiteSpace(input.CardTypeName) ? cardTypeName : input.CardTypeName.Trim(),
            CardSourceCode = string.IsNullOrWhiteSpace(input.CardSourceCode) ? "HYUNDAIME" : input.CardSourceCode.Trim(),
            PointsInThePeriod = input.PointsInThePeriod,
            TotalAmountMember = input.TotalAmountMember,
            TotalSpentAmountMember = input.TotalSpentAmountMember,
            Balance = input.Balance > 0 ? input.Balance : input.TotalAmountMember - input.TotalSpentAmountMember,
            PointAvail = input.PointAvail > 0 ? input.PointAvail : input.PointsInThePeriod,
            PointTotal = input.PointTotal > 0 ? input.PointTotal : input.PointsInThePeriod,
            AmountChTotal = input.AmountChTotal,
            CustomerCode = string.IsNullOrWhiteSpace(input.CustomerCode) ? $"CUS{1000 + count}" : input.CustomerCode.Trim(),
            CustomerName = input.CustomerName.Trim(),
            CustomerIDCardNo = input.CustomerIDCardNo?.Trim(),
            CustomerGender = string.IsNullOrWhiteSpace(input.CustomerGender) ? "M" : input.CustomerGender.Trim(),
            DateOfBirth = input.DateOfBirth?.Trim(),
            CustomerMobile = input.CustomerMobile?.Trim(),
            CustomerAddress = input.CustomerAddress?.Trim(),
            ProvinceName = input.ProvinceName?.Trim() ?? "Hà Nội",
            DistrictName = input.DistrictName?.Trim(),
            PlateNo = input.PlateNo?.Trim(),
            VIN = input.VIN?.Trim(),
            TradeMarkCode = "HYUNDAI",
            ModelCode = input.ModelCode?.Trim() ?? "TUCSON",
            ModelName = input.ModelName?.Trim() ?? "Hyundai Tucson",
            EffDateStart = string.IsNullOrWhiteSpace(input.EffDateStart) ? DateTime.Now.ToString("yyyy-MM-dd") : input.EffDateStart.Trim(),
            EffDateEnd = string.IsNullOrWhiteSpace(input.EffDateEnd) ? DateTime.Now.AddYears(1).ToString("yyyy-MM-dd") : input.EffDateEnd.Trim(),
            CardStatus = "ACTIVE",
            MemberStatus = "ACTIVE",
            DealerCode = string.IsNullOrWhiteSpace(input.DealerCode) ? "HTC.HN01" : input.DealerCode.Trim(),
            CreateDateTime = now,
            LogLUDateTime = now,
            Remark = input.Remark?.Trim() ?? "Phát hành từ MiniMobile Portal",
            DeletionStatus = "0",
            RegistrationDate = DateTime.Now.ToString("yyyy-MM-dd"),
            PointPurchaseAddCar = input.PointPurchaseAddCar,
            PointBonus = input.PointBonus,
            QtyVisitAvail = input.QtyVisitAvail > 0 ? input.QtyVisitAvail : 1
        };
        db.CrdCards.Add(entity);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã phát hành thẻ hội viên", item = entity });
    }

    [HttpPut("cards/{cardNo}/add-points")]
    public async Task<IActionResult> AddCardPoints(string cardNo, [FromBody] AddPointsDto? dto)
    {
        var cardUpper = cardNo.Trim().ToUpperInvariant();
        var card = await db.CrdCards.FirstOrDefaultAsync(x => x.CardNo.ToUpper() == cardUpper);
        if (card == null) return NotFound(new { error = $"Không tìm thấy thẻ {cardNo}" });
        var pts = dto?.Points ?? 0;
        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        card.PointAvail += pts;
        card.PointTotal += Math.Max(0, pts);
        card.PointsInThePeriod += Math.Max(0, pts);
        card.LogLUDateTime = now;

        var txCount = await db.CrdCardTransactions.CountAsync() + 1;
        db.CrdCardTransactions.Add(new CrdCardTransactionEntity
        {
            AutoId = $"TX{DateTime.Now:yyyyMM}{txCount:D3}",
            RefCode = dto?.RefCode ?? $"OPS-{txCount:D4}",
            DealPointType = string.IsNullOrWhiteSpace(dto?.DealPointType) ? "SERVICE" : dto!.DealPointType!.Trim(),
            CardNo = card.CardNo,
            CardType = card.CardType,
            CardTypeName = card.CardTypeName,
            PointChTotal = pts,
            AmountChTotal = pts * 1000,
            CustomerCode = card.CustomerCode,
            CustomerName = card.CustomerName,
            PlateNo = card.PlateNo,
            VIN = card.VIN,
            TradeMarkCode = card.TradeMarkCode,
            ModelCode = card.ModelCode,
            ModelName = card.ModelName,
            CreateDateTime = now,
            LogLUDateTime = now,
            DeletionStatus = "0",
            DealerCode = card.DealerCode,
            MemberNo = card.MemberNo,
            AmountChAfter = card.Balance,
            PointChRankTotal = pts,
            PointExpiryDTime = DateTime.Now.AddYears(1).ToString("yyyy-MM-dd 23:59:59"),
            AmountRef = dto?.AmountRef ?? 0
        });
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã cập nhật điểm thẻ hội viên", card });
    }

    [HttpDelete("cards/{cardNo}")]
    public async Task<IActionResult> DeleteCard(string cardNo)
    {
        var cardUpper = cardNo.Trim().ToUpperInvariant();
        var card = await db.CrdCards.FirstOrDefaultAsync(x => x.CardNo.ToUpper() == cardUpper);
        if (card == null) return NotFound(new { error = $"Không tìm thấy thẻ {cardNo}" });
        db.CrdCards.Remove(card);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã xóa thẻ hội viên", cardNo = card.CardNo });
    }

    // ==================== 4. Mst_Program (Chương trình ưu đãi) ====================
    [HttpPost("programs")]
    public async Task<IActionResult> CreateProgram([FromBody] MstProgramEntity? input)
    {
        if (input == null || string.IsNullOrWhiteSpace(input.ProgramCode) || string.IsNullOrWhiteSpace(input.ProgramName))
            return BadRequest(new { error = "Cần nhập Mã và Tên chương trình." });

        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        var entity = new MstProgramEntity
        {
            ProgramCode = input.ProgramCode.Trim().ToUpperInvariant(),
            ProgramName = input.ProgramName.Trim(),
            ProgramDesc = input.ProgramDesc?.Trim(),
            DealPointType = string.IsNullOrWhiteSpace(input.DealPointType) ? "SERVICE" : input.DealPointType.Trim(),
            CardType = string.IsNullOrWhiteSpace(input.CardType) ? "PLATINUM" : input.CardType.Trim(),
            ProgramType = string.IsNullOrWhiteSpace(input.ProgramType) ? "SERVICE" : input.ProgramType.Trim(),
            Qty = input.Qty,
            Point = input.Point,
            AmountUnit = input.AmountUnit > 0 ? input.AmountUnit : 1000,
            EffDateStart = string.IsNullOrWhiteSpace(input.EffDateStart) ? DateTime.Now.ToString("yyyy-MM-dd") : input.EffDateStart.Trim(),
            EffDateEnd = string.IsNullOrWhiteSpace(input.EffDateEnd) ? "2027-12-31" : input.EffDateEnd.Trim(),
            FlagActive = "1",
            DealerCode = string.IsNullOrWhiteSpace(input.DealerCode) ? "HTC.HN01" : input.DealerCode.Trim(),
            DeletionStatus = "0",
            CreateDateTime = now,
            LogLUDateTime = now,
            PointRatio = input.PointRatio,
            DiscountRate = input.DiscountRate,
            Unit = input.Unit?.Trim() ?? "",
            VoucherExpireDays = input.VoucherExpireDays,
            ModelCode = string.IsNullOrWhiteSpace(input.ModelCode) ? "ALL" : input.ModelCode.Trim()
        };
        db.MstPrograms.Add(entity);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã tạo chương trình ưu đãi", item = entity });
    }

    [HttpDelete("programs/{programCode}")]
    public async Task<IActionResult> DeleteProgram(string programCode)
    {
        var codeUpper = programCode.Trim().ToUpperInvariant();
        var row = await db.MstPrograms.FirstOrDefaultAsync(x => x.ProgramCode.ToUpper() == codeUpper);
        if (row == null) return NotFound(new { error = $"Không tìm thấy chương trình {programCode}" });
        db.MstPrograms.Remove(row);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã xóa chương trình ưu đãi", programCode = row.ProgramCode });
    }

    // ==================== 5. HTCWeb_News (Tin tức Website HTC) ====================
    [HttpPost("news")]
    public async Task<IActionResult> CreateNews([FromBody] HtcWebNewsEntity? input)
    {
        if (input == null || string.IsNullOrWhiteSpace(input.Title))
            return BadRequest(new { error = "Cần nhập Tiêu đề bài viết." });
        var now = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");
        var entity = new HtcWebNewsEntity
        {
            Title = input.Title.Trim(),
            Description = input.Description?.Trim(),
            TypeId = input.TypeId > 0 ? input.TypeId : 1,
            Type = string.IsNullOrWhiteSpace(input.Type) ? "Tin sản phẩm" : input.Type.Trim(),
            DealerCode = string.IsNullOrWhiteSpace(input.DealerCode) ? "HTC" : input.DealerCode.Trim(),
            DealerName = string.IsNullOrWhiteSpace(input.DealerName) ? "Hyundai Thành Công" : input.DealerName.Trim(),
            Content = string.IsNullOrWhiteSpace(input.Content) ? $"<p>{input.Description}</p>" : input.Content,
            Image = string.IsNullOrWhiteSpace(input.Image) ? "/images/news/default.jpg" : input.Image.Trim(),
            DeletionStatus = 0,
            FlagActive = 1,
            CreateDateTime = now,
            LogLUDateTime = now,
            PublishDateTime = now
        };
        db.HtcWebNews.Add(entity);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã đăng bài viết Website HTC", item = entity });
    }

    [HttpDelete("news/{id:int}")]
    public async Task<IActionResult> DeleteNews(int id)
    {
        var row = await db.HtcWebNews.FirstOrDefaultAsync(x => x.Id == id);
        if (row == null) return NotFound(new { error = $"Không tìm thấy bài viết #{id}" });
        db.HtcWebNews.Remove(row);
        await db.SaveChangesAsync();
        return Ok(new { message = "Đã xóa bài viết", id });
    }
}

public record StatusUpdateDto(string? StatusCode);
public record AddPointsDto(long Points, string? RefCode, string? DealPointType, double AmountRef);
