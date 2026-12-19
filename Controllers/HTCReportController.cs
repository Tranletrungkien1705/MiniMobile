using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using MiniMobile.Data;
using MiniMobile.Models;
using MiniMobile.Services;

namespace MiniMobile.Controllers;

/// <summary>
/// Port 1:1 từ ERP.HTCMobile.Web/Controllers/HTCReportController.cs (đủ 14/14 actions).
/// Bảng: Dls_DealCustomer, Ser_RO, Crd_Card, Mst_CardType, Crd_CardTransaction,
///       Mst_Program, Crd_Member, Crd_MemberDiscountTransaction, Mst_RankPolicy, Crd_Card_CalcRank.
/// </summary>
[ApiController]
[Authorize]
[Route("api/[controller]/[action]")]
public class HTCReportController(AppDbContext db) : ControllerBase
{
    /// <summary>1/14 — POST /api/HTCReport/GetCustomersBoughtCar (bảng Dls_DealCustomer, 16 cột).</summary>
    [HttpPost]
    public async Task<ActionResult<ServiceResultMobile<DMSSales_CustomersBoughtCar>>> GetCustomersBoughtCar(
        [FromBody] CustomersBoughtCarInput? input)
    {
        if (input == null) return BadRequest(new { error = "Payload CustomersBoughtCarInput không được rỗng." });
        var result = new DMSSales_CustomersBoughtCar();
        var errParams = MakeErrParams("GetCustomersBoughtCar");
        try
        {
            HtcMobileGuards.CheckGatewayAuthentication_OS(input.GwUserCode, input.GwPassword, errParams);
            var fromDate = HtcMobileGuards.StdDTime(input.FromDate);
            var toRaw = string.IsNullOrEmpty(input.ToDate) ? HtcMobileGuards.DefaultToDate : input.ToDate;
            var toDate = HtcMobileGuards.StdDTime(toRaw);
            var count = HtcMobileGuards.RefineCount(input.Count);

            var all = await db.DlsDealCustomers.AsNoTracking().OrderByDescending(x => x.Id).ToListAsync();
            var matched = all.Where(x => HtcMobileGuards.InDateRange(x.LogLUDateTime, fromDate, toDate)).ToList();

            result.ItemCount = matched.Count;
            result.Items = matched.Take((int)Math.Min(count, int.MaxValue)).Select(x => new DMSSales_Dls_DealCustomer
            {
                DealNo = x.DealNo, CustomerCode = x.CustomerCode, CustomerName = x.CustomerName,
                CustomerMobile = x.CustomerMobile, DealDate = x.DealDate, CustomerIDCardNo = x.CustomerIDCardNo,
                CustomerGender = x.CustomerGender, CustomerAddress = x.CustomerAddress, PlateNo = x.PlateNo,
                VIN = x.VIN, TradeMarkCode = x.TradeMarkCode, ModelCode = x.ModelCode, ModelName = x.ModelName,
                DealerCode = x.DealerCode, CreateDateTime = x.CreateDateTime, LogLUDateTime = x.LogLUDateTime
            }).ToList();

            return Ok(new ServiceResultMobile<DMSSales_CustomersBoughtCar> { Message = "0", Customers = result });
        }
        catch (Exception ex)
        {
            return Ok(new ServiceResultMobile<DMSSales_CustomersBoughtCar>
            {
                Message = HtcMobileGuards.BuildErrorMessage(ex, "GetCustomersBoughtCar", errParams),
                Customers = result
            });
        }
    }

    /// <summary>
    /// 2/14 — POST /api/HTCReport/GetCustomersUsedService (bảng Ser_RO / Ser_CustomerCare, 18 cột).
    /// Guard từ BizCarSv.TVO.cs:260-271: IsReRepair='0', ROType in (BDD,SCC,SCD,SCS), Status='FNS',
    /// ExpenseType in (ROREPAIR,ROINSURANCE), phí phát sinh > 0 VNĐ, order by LogLUDateTime asc.
    /// </summary>
    [HttpPost]
    public async Task<ActionResult<ServiceResultMobileCustUsedSv<CustomersUsedService>>> GetCustomersUsedService(
        [FromBody] CustomersUsedServiceInput? input)
    {
        if (input == null) return BadRequest(new { error = "Payload CustomersUsedServiceInput không được rỗng." });
        var result = new CustomersUsedService();
        var errParams = MakeErrParams("GetCustomersUsedService");
        try
        {
            HtcMobileGuards.CheckGatewayAuthentication_OS(input.GwUserCode, input.GwPassword, errParams);
            var count = HtcMobileGuards.RefineCount(input.Count);
            var fromDate = HtcMobileGuards.StdDTime(input.FromDate);
            var toRaw = string.IsNullOrEmpty(input.ToDate) ? HtcMobileGuards.DefaultToDate : input.ToDate;
            var toDate = HtcMobileGuards.StdDTime(toRaw);

            var all = await db.SerRos.AsNoTracking().ToListAsync();
            var matched = all
                .Where(ro => ro.IsReRepair == "0"
                    && HtcMobileGuards.AllowedUsedServiceRoTypes.Contains(ro.ROType ?? "")
                    && (ro.StatusCode == "FNS" || ro.StatusCode == "PAID")
                    && HtcMobileGuards.AllowedUsedServiceExpenseTypes.Contains(ro.ExpenseType ?? "")
                    && HtcMobileGuards.CalcCustomerServiceFee(ro) > 0.0
                    && HtcMobileGuards.InDateRange(ro.LogLUDateTime, fromDate, toDate))
                .OrderBy(ro => HtcMobileGuards.PadDTime(ro.LogLUDateTime), StringComparer.Ordinal)
                .ToList();

            // BizCarSv.TVO.cs:300 — MyCount đếm trước cắt trang (#tbl_Ser_CustomerCare_Draft)
            result.ItemCount = matched.Count;
            result.Items = matched.Take((int)Math.Min(count, int.MaxValue)).Select(ro => new DMSSV_CustomersUsedService
            {
                ROID = ro.ROID, RONo = ro.RONo, CustomerCode = ro.CustomerCode, CustomerName = ro.CustomerName,
                CustomerMobile = ro.CustomerMobile, ActualDeliveryDate = ro.ActualDeliveryDate,
                CustomerIDCardNo = ro.CustomerIDCardNo, CustomerGender = ro.CustomerGender,
                CustomerAddress = ro.CustomerAddress, CarID = ro.CarID, PlateNo = ro.PlateNo, VIN = ro.VIN,
                TradeMarkCode = ro.TradeMarkCode, ModelCode = ro.ModelCode, ModelName = ro.ModelName,
                DealerCode = ro.DealerCode, CreateDateTime = ro.CreateDateTime, LogLUDateTime = ro.LogLUDateTime
            }).ToList();

            return Ok(new ServiceResultMobileCustUsedSv<CustomersUsedService> { Message = "0", Ser_Customer = result });
        }
        catch (Exception ex)
        {
            return Ok(new ServiceResultMobileCustUsedSv<CustomersUsedService>
            {
                Message = HtcMobileGuards.BuildErrorMessage(ex, "GetCustomersUsedService", errParams),
                Ser_Customer = result
            });
        }
    }

    /// <summary>
    /// 3/14 — POST /api/HTCReport/GetServiceReminders (bảng Ser_RO, 14 cột).
    /// Guard từ BizCarSv.TVO.cs:705-778:
    ///   - StdDTime(Date) rồi StandardizeDate(Date) cắt giờ → yyyy-MM-dd
    ///   - Chỉ giữ RO mới nhất (Max(RoNumericId)) cho mỗi cặp (PlateNo, DealerCode) trên toàn Ser_RO
    ///   - Khớp đúng ngày ReminderMaintanceDate == date (bù " 00:00:00" chống bẫy chuỗi)
    ///   - ItemCount = lst.Count (HTCReportController.cs:273)
    /// </summary>
    [HttpPost]
    public async Task<ActionResult<ServiceResultMobileSVReminders<GetServiceReminders>>> GetServiceReminders(
        [FromBody] GetServiceRemindersInput? input)
    {
        if (input == null) return BadRequest(new { error = "Payload GetServiceRemindersInput không được rỗng." });
        var result = new GetServiceReminders();
        var errParams = MakeErrParams("GetServiceReminders");
        try
        {
            HtcMobileGuards.CheckGatewayAuthentication_OS(input.GwUserCode, input.GwPassword, errParams);
            var stdDTime = HtcMobileGuards.StdDTime(input.Date);
            var count = HtcMobileGuards.RefineCount(input.Count);
            var targetDate = HtcMobileGuards.StandardizeDate(stdDTime);

            var all = await db.SerRos.AsNoTracking().ToListAsync();

            // Giữ đúng 1 RO mới nhất (Max(ROID)) mỗi cặp (PlateNo, DealerCode) trên toàn Ser_RO
            var latestPerCar = all
                .GroupBy(r => ((r.PlateNo ?? "").Trim().ToUpperInvariant(), (r.DealerCode ?? "").Trim().ToUpperInvariant()))
                .Select(g => g.OrderByDescending(x => x.RoNumericId).First())
                .ToList();

            IEnumerable<SerRoEntity> query = latestPerCar;
            if (!string.IsNullOrEmpty(targetDate))
            {
                var targetMidnight = targetDate + " 00:00:00";
                query = query.Where(r => string.Equals(
                    HtcMobileGuards.PadDTime(r.ReminderMaintanceDate),
                    targetMidnight,
                    StringComparison.Ordinal));
            }

            var items = query
                .Take((int)Math.Min(count, int.MaxValue))
                .Select(ro => new DMSSV_GetServiceReminders
                {
                    ROID = ro.ROID, RONo = ro.RONo, CustomerCode = ro.CustomerCode,
                    CustomerName = ro.CustomerName, CustomerMobile = ro.CustomerMobile,
                    CustomerIDCardNo = ro.CustomerIDCardNo, CarID = ro.CarID, PlateNo = ro.PlateNo,
                    VIN = ro.VIN, TradeMarkCode = ro.TradeMarkCode, ModelCode = ro.ModelCode,
                    ModelName = ro.ModelName, ReminderMaintanceDate = ro.ReminderMaintanceDate,
                    DealerCode = ro.DealerCode
                }).ToList();

            result.ItemCount = items.Count;
            result.Items = items;

            return Ok(new ServiceResultMobileSVReminders<GetServiceReminders> { Message = "0", ServiceReminders = result });
        }
        catch (Exception ex)
        {
            return Ok(new ServiceResultMobileSVReminders<GetServiceReminders>
            {
                Message = HtcMobileGuards.BuildErrorMessage(ex, "GetServiceReminders", errParams),
                ServiceReminders = result
            });
        }
    }

    /// <summary>
    /// 4/14 — POST /api/HTCReport/GetMembershipCards (bảng Crd_Card, 39 cột đang bật — loại 2 cột comment ở nguồn).
    /// Guard từ HTCMobileTVO.cs:1168-1178 (_New20190310): StdDTime(From) → StdDTime(To) → mặc định ToDate; order by CardNo desc; ItemCount đếm trước cắt.
    /// </summary>
    [HttpPost]
    public async Task<ActionResult<ServiceResultMobileMembershipCards<GetMembershipCards>>> GetMembershipCards(
        [FromBody] MembershipCardsInput? input)
    {
        if (input == null) return BadRequest(new { error = "Payload MembershipCardsInput không được rỗng." });
        var result = new GetMembershipCards();
        var errParams = MakeErrParams("GetMembershipCards");
        try
        {
            HtcMobileGuards.CheckGatewayAuthentication_OS(input.GwUserCode, input.GwPassword, errParams);
            var fromDate = HtcMobileGuards.StdDTime(input.FromDate);
            var toDate = HtcMobileGuards.StdDTime(input.ToDate);
            toDate = string.IsNullOrWhiteSpace(toDate) ? HtcMobileGuards.DefaultToDate : toDate;
            var count = HtcMobileGuards.RefineCount(input.Count);

            var all = await db.CrdCards.AsNoTracking().OrderByDescending(x => x.CardNo).ToListAsync();
            var matched = all.Where(x => HtcMobileGuards.InDateRange(x.LogLUDateTime, fromDate, toDate)).ToList();

            result.ItemCount = matched.Count;
            result.Items = matched.Take((int)Math.Min(count, int.MaxValue)).Select(c => new Membership_GetMembershipCards
            {
                MemberNo = c.MemberNo, CardNo = c.CardNo, CardType = c.CardType, CardTypeName = c.CardTypeName,
                CardSourceCode = c.CardSourceCode, PointsInThePeriod = c.PointsInThePeriod,
                PointAvail = c.PointAvail, PointTotal = c.PointTotal,
                TotalAmountMember = c.TotalAmountMember, TotalSpentAmountMember = c.TotalSpentAmountMember,
                Balance = c.Balance, CustomerCode = c.CustomerCode, CustomerName = c.CustomerName,
                CustomerIDCardNo = c.CustomerIDCardNo, CustomerGender = c.CustomerGender,
                DateOfBirth = c.DateOfBirth, CustomerMobile = c.CustomerMobile, CustomerAddress = c.CustomerAddress,
                ProvinceCode = c.ProvinceCode, ProvinceName = c.ProvinceName, DistrictCode = c.DistrictCode,
                DistrictName = c.DistrictName, PlateNo = c.PlateNo, VIN = c.VIN, TradeMarkCode = c.TradeMarkCode,
                ModelCode = c.ModelCode, ModelName = c.ModelName, EffDateStart = c.EffDateStart,
                EffDateEnd = c.EffDateEnd, CardStatus = c.CardStatus, MemberStatus = c.MemberStatus,
                DealerCode = c.DealerCode, CreateDateTime = c.CreateDateTime, LogLUDateTime = c.LogLUDateTime,
                DeletionDateTime = c.DeletionDateTime, Remark = c.Remark, DeletionStatus = c.DeletionStatus,
                RegistrationDate = c.RegistrationDate, PointPurchaseAddCar = c.PointPurchaseAddCar,
                PointBonus = c.PointBonus, QtyVisitAvail = c.QtyVisitAvail
            }).ToList();

            return Ok(new ServiceResultMobileMembershipCards<GetMembershipCards> { Message = "0", MembershipCards = result });
        }
        catch (Exception ex)
        {
            return Ok(new ServiceResultMobileMembershipCards<GetMembershipCards>
            {
                Message = HtcMobileGuards.BuildErrorMessage(ex, "GetMembershipCards", errParams),
                MembershipCards = result
            });
        }
    }

    /// <summary>5/14 — POST /api/HTCReport/GetMembershipRanks (bảng Mst_CardType, 7 cột, không có Count).</summary>
    [HttpPost]
    public async Task<ActionResult<ServiceResultMobileMembershipRanks<GetMembershipRanks>>> GetMembershipRanks(
        [FromBody] MembershipRanksInput? input)
    {
        if (input == null) return BadRequest(new { error = "Payload MembershipRanksInput không được rỗng." });
        var result = new GetMembershipRanks();
        var errParams = MakeErrParams("GetMembershipCards"); // giữ nguyên strControllerName ở HTCReportController.cs:402
        try
        {
            HtcMobileGuards.CheckGatewayAuthentication_OS(input.GwUserCode, input.GwPassword, errParams);
            var fromDate = HtcMobileGuards.StdDTime(input.FromDate);
            var toRaw = string.IsNullOrWhiteSpace(input.ToDate) ? HtcMobileGuards.DefaultToDate : input.ToDate;
            var toDate = HtcMobileGuards.StdDTime(toRaw);

            var all = await db.MstCardTypes.AsNoTracking().OrderByDescending(x => x.CardType).ToListAsync();
            var matched = all.Where(x => HtcMobileGuards.InDateRange(x.LogLUDateTime, fromDate, toDate)).ToList();

            result.ItemCount = matched.Count;
            result.Items = matched.Select(r => new Membership_GetMembershipRanks
            {
                CardType = r.CardType, CardTypeName = r.CardTypeName, CreateDateTime = r.CreateDateTime,
                LogLUDateTime = r.LogLUDateTime, DeletionDateTime = r.DeletionDateTime,
                DeletionStatus = r.DeletionStatus, FlagActive = r.FlagActive
            }).ToList();

            return Ok(new ServiceResultMobileMembershipRanks<GetMembershipRanks> { Message = "0", MstCardType = result });
        }
        catch (Exception ex)
        {
            return Ok(new ServiceResultMobileMembershipRanks<GetMembershipRanks>
            {
                Message = HtcMobileGuards.BuildErrorMessage(ex, "GetMembershipCards", errParams),
                MstCardType = result
            });
        }
    }

    /// <summary>
    /// 6/14 — POST /api/HTCReport/GetPointsHistory (bảng Crd_CardTransaction, 26 cột).
    /// Guard HTCMobileTVO.cs:1660: PointChTotal > 0 || AmountChTotal != 0 || DiscountAmount != 0; order by AutoId desc.
    /// </summary>
    [HttpPost]
    public async Task<ActionResult<ServiceResultMobilePointsHistory<GetPointsHistory>>> GetPointsHistory(
        [FromBody] GetPointsHistoryInput? input)
    {
        if (input == null) return BadRequest(new { error = "Payload GetPointsHistoryInput không được rỗng." });
        var result = new GetPointsHistory();
        var errParams = MakeErrParams("GetPointsHistory");
        try
        {
            HtcMobileGuards.CheckGatewayAuthentication_OS(input.GwUserCode, input.GwPassword, errParams);
            var count = HtcMobileGuards.RefineCount(input.Count);
            var fromDate = HtcMobileGuards.StdDTime(input.FromDate);
            var toRaw = string.IsNullOrWhiteSpace(input.ToDate) ? HtcMobileGuards.DefaultToDate : input.ToDate;
            var toDate = HtcMobileGuards.StdDTime(toRaw);

            var all = await db.CrdCardTransactions.AsNoTracking().OrderByDescending(x => x.AutoId).ToListAsync();
            var matched = all
                .Where(t => (t.PointChTotal > 0 || Math.Abs(t.AmountChTotal) > 0.000001 || Math.Abs(t.DiscountAmount) > 0.000001)
                    && HtcMobileGuards.InDateRange(t.LogLUDateTime, fromDate, toDate))
                .ToList();

            result.ItemCount = matched.Count;
            result.Items = matched.Take((int)Math.Min(count, int.MaxValue)).Select(t => new Membership_GetPointsHistory
            {
                AutoId = t.AutoId, RefCode = t.RefCode, DealPointType = t.DealPointType, CardNo = t.CardNo,
                CardType = t.CardType, CardTypeName = t.CardTypeName, PointChTotal = t.PointChTotal,
                AmountChTotal = t.AmountChTotal, CustomerCode = t.CustomerCode, CustomerName = t.CustomerName,
                PlateNo = t.PlateNo, TradeMarkCode = t.TradeMarkCode, ModelCode = t.ModelCode, ModelName = t.ModelName,
                CreateDateTime = t.CreateDateTime, LogLUDateTime = t.LogLUDateTime, DeletionDateTime = t.DeletionDateTime,
                DeletionStatus = t.DeletionStatus, DealerCode = t.DealerCode, Email = t.Email, MemberNo = t.MemberNo,
                AmountChAfter = t.AmountChAfter, PointChRankTotal = t.PointChRankTotal,
                PointExpiryDTime = t.PointExpiryDTime, AmountRef = t.AmountRef, DiscountAmount = t.DiscountAmount
            }).ToList();

            return Ok(new ServiceResultMobilePointsHistory<GetPointsHistory> { Message = "0", PointsHistory = result });
        }
        catch (Exception ex)
        {
            return Ok(new ServiceResultMobilePointsHistory<GetPointsHistory>
            {
                Message = HtcMobileGuards.BuildErrorMessage(ex, "GetPointsHistory", errParams),
                PointsHistory = result
            });
        }
    }

    /// <summary>
    /// 7/14 — POST /api/HTCReport/GetUsedBenefitsHistory (bảng Crd_CardTransaction, 21 cột).
    /// Guard HTCMobileTVO.cs:2004: QtyPrUsed > 0.
    /// </summary>
    [HttpPost]
    public async Task<ActionResult<ServiceResultUsedBenefitsHistory<GetUsedBenefitsHistory>>> GetUsedBenefitsHistory(
        [FromBody] GetUsedBenefitsHistoryInput? input)
    {
        if (input == null) return BadRequest(new { error = "Payload GetUsedBenefitsHistoryInput không được rỗng." });
        var result = new GetUsedBenefitsHistory();
        var errParams = MakeErrParams("GetPointsHistory"); // nguồn HTCReportController.cs:588
        try
        {
            HtcMobileGuards.CheckGatewayAuthentication_OS(input.GwUserCode, input.GwPassword, errParams);
            var count = HtcMobileGuards.RefineCount(input.Count);
            var fromDate = HtcMobileGuards.StdDTime(input.FromDate);
            var toRaw = string.IsNullOrWhiteSpace(input.ToDate) ? HtcMobileGuards.DefaultToDate : input.ToDate;
            var toDate = HtcMobileGuards.StdDTime(toRaw);

            var all = await db.CrdCardTransactions.AsNoTracking().OrderByDescending(x => x.AutoId).ToListAsync();
            var matched = all
                .Where(t => t.QtyPrUsed > 0 && HtcMobileGuards.InDateRange(t.LogLUDateTime, fromDate, toDate))
                .ToList();

            result.ItemCount = matched.Count;
            result.Items = matched.Take((int)Math.Min(count, int.MaxValue)).Select(t => new Membership_GetUsedBenefitsHistory
            {
                AutoId = t.AutoId, PrProgramCode = t.PrProgramCode, PrProgramName = t.PrProgramName,
                Qty = t.Qty, QtyPrUsed = t.QtyPrUsed, QtyBenefitUsed = t.QtyBenefitUsed, CardNo = t.CardNo,
                CardType = t.CardType, CardTypeName = t.CardTypeName, CustomerCode = t.CustomerCode,
                CustomerName = t.CustomerName, VIN = t.VIN, PlateNo = t.PlateNo, UsePrmDTime = t.UsePrmDTime,
                DealerCode = t.DealerCode, RefNo = t.RefCode, MemberNo = t.MemberNo,
                CreateDateTime = t.CreateDateTime, LogLUDateTime = t.LogLUDateTime,
                DeletionDateTime = t.DeletionDateTime, DeletionStatus = t.DeletionStatus
            }).ToList();

            return Ok(new ServiceResultUsedBenefitsHistory<GetUsedBenefitsHistory> { Message = "0", UsedBenefitsHistory = result });
        }
        catch (Exception ex)
        {
            return Ok(new ServiceResultUsedBenefitsHistory<GetUsedBenefitsHistory>
            {
                Message = HtcMobileGuards.BuildErrorMessage(ex, "GetPointsHistory", errParams),
                UsedBenefitsHistory = result
            });
        }
    }

    /// <summary>
    /// 8/14 — POST /api/HTCReport/GetBenefits (bảng Mst_Program, 22 cột).
    /// Công thức PointRatio (HTCMobileTVO.cs:2380, 2515, 2645, 2812).
    /// </summary>
    [HttpPost]
    public async Task<ActionResult<ServiceResultGetBenefits<GetBenefits>>> GetBenefits(
        [FromBody] GetBenefitsInput? input)
    {
        if (input == null) return BadRequest(new { error = "Payload GetBenefitsInput không được rỗng." });
        var result = new GetBenefits();
        var errParams = MakeErrParams("GetBenefits");
        try
        {
            HtcMobileGuards.CheckGatewayAuthentication_OS(input.GwUserCode, input.GwPassword, errParams);
            var count = HtcMobileGuards.RefineCount(input.Count);
            var fromDate = HtcMobileGuards.StdDTime(input.FromDate);
            var toRaw = string.IsNullOrWhiteSpace(input.ToDate) ? HtcMobileGuards.DefaultToDate : input.ToDate;
            var toDate = HtcMobileGuards.StdDTime(toRaw);

            var all = await db.MstPrograms.AsNoTracking().OrderBy(x => x.Id).ToListAsync();
            var matched = all.Where(p => HtcMobileGuards.InDateRange(p.LogLUDateTime, fromDate, toDate)).ToList();

            result.ItemCount = matched.Count;
            result.Items = matched.Take((int)Math.Min(count, int.MaxValue)).Select(p => new Membership_GetBenefits
            {
                ProgramCode = p.ProgramCode, ProgramName = p.ProgramName, ProgramDesc = p.ProgramDesc,
                DealPointType = p.DealPointType, CardType = p.CardType, ProgramType = p.ProgramType,
                Qty = p.Qty, Point = p.Point, AmountUnit = p.AmountUnit, EffDateStart = p.EffDateStart,
                EffDateEnd = p.EffDateEnd, FlagActive = p.FlagActive, DealerCode = p.DealerCode,
                DeletionStatus = p.DeletionStatus, CreateDateTime = p.CreateDateTime, LogLUDateTime = p.LogLUDateTime,
                DeletionDateTime = p.DeletionDateTime,
                PointRatio = HtcMobileGuards.CalcBenefitPointRatio(p),
                DiscountRate = p.DiscountRate, Unit = p.Unit, VoucherExpireDays = p.VoucherExpireDays,
                ModelCode = p.ModelCode
            }).ToList();

            return Ok(new ServiceResultGetBenefits<GetBenefits> { Message = "0", Benefits = result });
        }
        catch (Exception ex)
        {
            return Ok(new ServiceResultGetBenefits<GetBenefits>
            {
                Message = HtcMobileGuards.BuildErrorMessage(ex, "GetBenefits", errParams),
                Benefits = result
            });
        }
    }

    /// <summary>
    /// 9/14 — POST /api/HTCReport/GetSerRoService (bảng Ser_RO, 25 cột).
    /// Guard + công thức BizCarSv.TVO.cs:2771-2842:
    ///   - Chỉ StatusCode in ('CRE','PRT','HRO','INGA','RPRD','CEND','FNS')
    ///   - Ánh xạ StatusName tiếng Việt, tiền tố 'BG-' + RONo
    ///   - ItemCount đếm SAU cắt trang (#tbl_Ser_Ro_Filter)
    /// </summary>
    [HttpPost]
    public async Task<ActionResult<ServiceResultGetSerRoService<SerRoService>>> GetSerRoService(
        [FromBody] GetSerRoServiceInput? input)
    {
        if (input == null) return BadRequest(new { error = "Payload GetSerRoServiceInput không được rỗng." });
        var result = new SerRoService();
        var errParams = MakeErrParams("GetSerRoService");
        try
        {
            HtcMobileGuards.CheckGatewayAuthentication_OS(input.GwUserCode, input.GwPassword, errParams);
            var count = HtcMobileGuards.RefineCount(input.Count);
            var fromDate = HtcMobileGuards.StdDTime(input.FromDate);
            var toRaw = string.IsNullOrEmpty(input.ToDate) ? HtcMobileGuards.DefaultToDate : input.ToDate;
            var toDate = HtcMobileGuards.StdDTime(toRaw);

            var all = await db.SerRos.AsNoTracking().ToListAsync();
            var filtered = all
                .Where(ro => HtcMobileGuards.AllowedSerRoStatuses.Contains(ro.StatusCode ?? "")
                    && HtcMobileGuards.InDateRange(ro.LogLUDateTime, fromDate, toDate))
                .OrderBy(ro => HtcMobileGuards.PadDTime(ro.LogLUDateTime), StringComparer.Ordinal)
                .Take((int)Math.Min(count, int.MaxValue))
                .Select(ro => new DMSSV_SerRoService
                {
                    CustomerCode = ro.CustomerCode, CustomerName = ro.CustomerName,
                    CustomerMobile = ro.CustomerMobile, CustomerIDCardNo = ro.CustomerIDCardNo,
                    PlateNo = ro.PlateNo, VIN = ro.VIN, TradeMarkCode = ro.TradeMarkCode,
                    ModelCode = ro.ModelCode, ModelName = ro.ModelName,
                    CheckInDateTime = ro.CheckInDateTime, ActualDeliveryDateTime = ro.ActualDeliveryDate,
                    PlanedDeliveryDateTime = ro.PlanedDeliveryDateTime, StatusCode = ro.StatusCode,
                    StatusName = HtcMobileGuards.MapSerRoStatusName(ro.StatusCode),
                    FlagPause = ro.FlagPause,
                    RONo = ro.RONo.StartsWith("BG-", StringComparison.OrdinalIgnoreCase) ? ro.RONo : "BG-" + ro.RONo,
                    CusRequest = ro.CusRequest, DealerCode = ro.DealerCode, KM = ro.KM,
                    CreatorCode = ro.CreatorCode, Creator = ro.Creator, CreateDateTime = ro.CreateDateTime,
                    LogLUDateTime = ro.LogLUDateTime, DeletionTime = ro.DeletionTime, DeletionStatus = ro.DeletionStatus
                }).ToList();

            // BizCarSv.TVO.cs:2771 — MyCount đếm trên #tbl_Ser_Ro_Filter
            result.ItemCount = filtered.Count;
            result.Items = filtered;

            return Ok(new ServiceResultGetSerRoService<SerRoService> { Message = "0", SerRoService = result });
        }
        catch (Exception ex)
        {
            return Ok(new ServiceResultGetSerRoService<SerRoService>
            {
                Message = HtcMobileGuards.BuildErrorMessage(ex, "GetSerRoService", errParams),
                SerRoService = result
            });
        }
    }

    /// <summary>10/14 — POST /api/HTCReport/GetUpgradeCardConditions (bảng Crd_Member, 9 cột, lọc thêm MemberNo).</summary>
    [HttpPost]
    public async Task<ActionResult<ServiceResultMobileMembershipMembers<GetUpgradeCardConditions>>> GetUpgradeCardConditions(
        [FromBody] MembershipUpgradeCardsInput? input)
    {
        if (input == null) return BadRequest(new { error = "Payload MembershipUpgradeCardsInput không được rỗng." });
        var result = new GetUpgradeCardConditions();
        var errParams = MakeErrParams("GetUpgradeCardConditions");
        try
        {
            HtcMobileGuards.CheckGatewayAuthentication_OS(input.GwUserCode, input.GwPassword, errParams);
            var fromDate = HtcMobileGuards.StdDTime(input.FromDate);
            var toDate = HtcMobileGuards.StdDTime(input.ToDate);
            toDate = string.IsNullOrWhiteSpace(toDate) ? HtcMobileGuards.DefaultToDate : toDate;
            var count = HtcMobileGuards.RefineCount(input.Count);

            var query = db.CrdMembers.AsNoTracking().AsQueryable();
            if (!string.IsNullOrWhiteSpace(input.MemberNo))
            {
                var memberNoUpper = input.MemberNo.Trim().ToUpperInvariant();
                query = query.Where(x => x.MemberNo.ToUpper() == memberNoUpper);
            }

            var all = await query.AsNoTracking().OrderBy(x => x.Id).ToListAsync();
            var matched = all.Where(x => HtcMobileGuards.InDateRange(x.LogLUDateTime, fromDate, toDate)).ToList();

            result.ItemCount = matched.Count;
            result.Items = matched.Take((int)Math.Min(count, int.MaxValue)).Select(m => new Membership_GetUpgradeCardConditions
            {
                MemberNo = m.MemberNo, DLCode = m.DLCode, CardNo = m.CardNo, CardType = m.CardType,
                QtyVisitAvail = m.QtyVisitAvail, PointAvail = m.PointAvail,
                MaxServicesInThePeriod = m.MaxServicesInThePeriod, MaxPointsInThePeriod = m.MaxPointsInThePeriod,
                LogLUDateTime = m.LogLUDateTime
            }).ToList();

            return Ok(new ServiceResultMobileMembershipMembers<GetUpgradeCardConditions> { Message = "0", MembershipMembers = result });
        }
        catch (Exception ex)
        {
            return Ok(new ServiceResultMobileMembershipMembers<GetUpgradeCardConditions>
            {
                Message = HtcMobileGuards.BuildErrorMessage(ex, "GetUpgradeCardConditions", errParams),
                MembershipMembers = result
            });
        }
    }

    /// <summary>11/14 — POST /api/HTCReport/GetMemberDiscountTransactions (bảng Crd_MemberDiscountTransaction, 18 cột, lọc thêm MemberNo).</summary>
    [HttpPost]
    public async Task<ActionResult<ServiceResultMobileMemberDiscountTransactions<GetMemberDiscountTransactions>>> GetMemberDiscountTransactions(
        [FromBody] MembershipUpgradeCardsInput? input)
    {
        if (input == null) return BadRequest(new { error = "Payload MembershipUpgradeCardsInput không được rỗng." });
        var result = new GetMemberDiscountTransactions();
        var errParams = MakeErrParams("GetMemberDiscountTransactions");
        try
        {
            HtcMobileGuards.CheckGatewayAuthentication_OS(input.GwUserCode, input.GwPassword, errParams);
            var fromDate = HtcMobileGuards.StdDTime(input.FromDate);
            var toDate = HtcMobileGuards.StdDTime(input.ToDate);
            toDate = string.IsNullOrWhiteSpace(toDate) ? HtcMobileGuards.DefaultToDate : toDate;
            var count = HtcMobileGuards.RefineCount(input.Count);

            var query = db.CrdMemberDiscountTransactions.AsNoTracking().AsQueryable();
            if (!string.IsNullOrWhiteSpace(input.MemberNo))
            {
                var memberNoUpper = input.MemberNo.Trim().ToUpperInvariant();
                query = query.Where(x => x.MemberNo != null && x.MemberNo.ToUpper() == memberNoUpper);
            }

            var all = await query.AsNoTracking().OrderByDescending(x => x.AutoId).ToListAsync();
            var matched = all.Where(x => HtcMobileGuards.InDateRange(x.LogLUDateTime, fromDate, toDate)).ToList();

            result.ItemCount = matched.Count;
            result.Items = matched.Take((int)Math.Min(count, int.MaxValue)).Select(d => new Membership_MemberDiscountTransaction
            {
                AutoId = d.AutoId, RefNo = d.RefNo, DLCode = d.DLCode, MemberNo = d.MemberNo, CardNo = d.CardNo,
                CardTypeUse = d.CardTypeUse, CardTypeName = d.CardTypeName, DealPointType = d.DealPointType,
                PolicyCode = d.PolicyCode, PolicyDiscountRate = d.PolicyDiscountRate,
                PointChTotal = d.PointChTotal > 0 ? d.PointChTotal : HtcMobileGuards.CalcDiscountAmount(d.AmountForDC, d.PolicyDiscountRate),
                AmountForDC = d.AmountForDC, MemberName = d.MemberName, PlateNo = d.PlateNo,
                TradeMarkCode = d.TradeMarkCode, ModelCode = d.ModelCode, CreateDate = d.CreateDate,
                LogLUDateTime = d.LogLUDateTime
            }).ToList();

            return Ok(new ServiceResultMobileMemberDiscountTransactions<GetMemberDiscountTransactions> { Message = "0", MemberDiscountTransactions = result });
        }
        catch (Exception ex)
        {
            return Ok(new ServiceResultMobileMemberDiscountTransactions<GetMemberDiscountTransactions>
            {
                Message = HtcMobileGuards.BuildErrorMessage(ex, "GetMemberDiscountTransactions", errParams),
                MemberDiscountTransactions = result
            });
        }
    }

    /// <summary>12/14 — POST /api/HTCReport/GetMstRankPolicy (bảng Mst_RankPolicy, 11 cột).</summary>
    [HttpPost]
    public async Task<ActionResult<ServiceResultMobileMstRankPolicy<GetMstRankPolicy>>> GetMstRankPolicy(
        [FromBody] MstRankPolicyInput? input)
    {
        if (input == null) return BadRequest(new { error = "Payload MstRankPolicyInput không được rỗng." });
        var result = new GetMstRankPolicy();
        var errParams = MakeErrParams("GetMstRankPolicy");
        try
        {
            HtcMobileGuards.CheckGatewayAuthentication_OS(input.GwUserCode, input.GwPassword, errParams);
            var fromDate = HtcMobileGuards.StdDTime(input.FromDate);
            var toDate = HtcMobileGuards.StdDTime(input.ToDate);
            toDate = string.IsNullOrWhiteSpace(toDate) ? HtcMobileGuards.DefaultToDate : toDate;
            var count = HtcMobileGuards.RefineCount(input.Count);

            var all = await db.MstRankPolicies.AsNoTracking().OrderBy(x => x.Id).ToListAsync();
            var matched = all.Where(x => HtcMobileGuards.InDateRange(x.LogLUDateTime, fromDate, toDate)).ToList();

            result.ItemCount = matched.Count;
            result.Items = matched.Take((int)Math.Min(count, int.MaxValue)).Select(r => new Membership_GetMstRankPolicy
            {
                RankPolicyCode = r.RankPolicyCode, DLCode = r.DLCode, CardType = r.CardType, Value = r.Value,
                PointUpBegin = r.PointUpBegin, QtyVisitUpBegin = r.QtyVisitUpBegin,
                PointKeepBegin = r.PointKeepBegin, QtyVisitKeepBegin = r.QtyVisitKeepBegin,
                QtyMonth = r.QtyMonth, CreateDateTime = r.CreateDateTime, LogLUDateTime = r.LogLUDateTime
            }).ToList();

            return Ok(new ServiceResultMobileMstRankPolicy<GetMstRankPolicy> { Message = "0", MstRankPolicy = result });
        }
        catch (Exception ex)
        {
            return Ok(new ServiceResultMobileMstRankPolicy<GetMstRankPolicy>
            {
                Message = HtcMobileGuards.BuildErrorMessage(ex, "GetMstRankPolicy", errParams),
                MstRankPolicy = result
            });
        }
    }

    /// <summary>13/14 — POST /api/HTCReport/GetExpirationPoints (bảng Crd_Card, 9 cột).</summary>
    [HttpPost]
    public async Task<ActionResult<ServiceResultGetExpirationPoints<GetExpirationPoints>>> GetExpirationPoints(
        [FromBody] GetExpirationPointsInput? input)
    {
        if (input == null) return BadRequest(new { error = "Payload GetExpirationPointsInput không được rỗng." });
        var result = new GetExpirationPoints();
        var errParams = MakeErrParams("GetExpirationPoints");
        try
        {
            HtcMobileGuards.CheckGatewayAuthentication_OS(input.GwUserCode, input.GwPassword, errParams);
            var fromDate = HtcMobileGuards.StdDTime(input.FromDate);
            var toDate = HtcMobileGuards.StdDTime(input.ToDate);
            toDate = string.IsNullOrWhiteSpace(toDate) ? HtcMobileGuards.DefaultToDate : toDate;
            var count = HtcMobileGuards.RefineCount(input.Count);

            var all = await db.CrdCards.AsNoTracking().OrderByDescending(x => x.CardNo).ToListAsync();
            var matched = all.Where(x => x.PointAvail > 0 && HtcMobileGuards.InDateRange(x.LogLUDateTime, fromDate, toDate)).ToList();

            result.ItemCount = matched.Count;
            result.Items = matched.Take((int)Math.Min(count, int.MaxValue)).Select(c => new Membership_GetExpirationPoints
            {
                MemberNo = c.MemberNo, CardNo = c.CardNo, CardType = c.CardType, CardTypeName = c.CardTypeName,
                CardSourceCode = c.CardSourceCode, PointCardRank = c.PointsInThePeriod,
                PointAvail = c.PointAvail, PointTotal = c.PointTotal, AmountChTotal = c.AmountChTotal
            }).ToList();

            return Ok(new ServiceResultGetExpirationPoints<GetExpirationPoints> { Message = "0", ExpirationPoints = result });
        }
        catch (Exception ex)
        {
            return Ok(new ServiceResultGetExpirationPoints<GetExpirationPoints>
            {
                Message = HtcMobileGuards.BuildErrorMessage(ex, "GetExpirationPoints", errParams),
                ExpirationPoints = result
            });
        }
    }

    /// <summary>14/14 — POST /api/HTCReport/GetCardRankExpect (bảng Crd_Card_CalcRank, 18 cột, công thức RankActionType UP/KEEP/DOWN).</summary>
    [HttpPost]
    public async Task<ActionResult<ServiceResultGetCardRankExpect<GetCardRankExpect>>> GetCardRankExpect(
        [FromBody] GetCardRankExpectInput? input)
    {
        if (input == null) return BadRequest(new { error = "Payload GetCardRankExpectInput không được rỗng." });
        var result = new GetCardRankExpect();
        var errParams = MakeErrParams("GetCardRankExpect");
        try
        {
            HtcMobileGuards.CheckGatewayAuthentication_OS(input.GwUserCode, input.GwPassword, errParams);
            var fromDate = HtcMobileGuards.StdDTime(input.FromDate);
            var toDate = HtcMobileGuards.StdDTime(input.ToDate);
            toDate = string.IsNullOrWhiteSpace(toDate) ? HtcMobileGuards.DefaultToDate : toDate;
            var count = HtcMobileGuards.RefineCount(input.Count);

            var all = await db.CrdCardCalcRanks.AsNoTracking().OrderByDescending(x => x.CardNo).ToListAsync();
            var matched = all.Where(x => HtcMobileGuards.InDateRange(x.LogLUDateTime, fromDate, toDate)).ToList();

            result.ItemCount = matched.Count;
            result.Items = matched.Take((int)Math.Min(count, int.MaxValue)).Select(r => new Membership_GetCardRankExpect
            {
                MemberNo = r.MemberNo, CardNo = r.CardNo, CardType = r.CardType, CardTypeName = r.CardTypeName,
                CardSourceCode = r.CardSourceCode, PointCardRank = r.PointCardRank, QtyVisitAvail = r.QtyVisitAvail,
                EffDateStart = r.EffDateStart, EffDateEnd = r.EffDateEnd, CardStatus = r.CardStatus,
                MemberStatus = r.MemberStatus, DLCodeRegis = r.DLCodeRegis, CardTypeUseExpect = r.CardTypeUseExpect,
                RankActionType = HtcMobileGuards.CalcRankActionType(r),
                QtyVisitUpBegin = r.QtyVisitUpBegin, PointUpBegin = r.PointUpBegin,
                QtyVisitKeepBegin = r.QtyVisitKeepBegin, PointKeepBegin = r.PointKeepBegin
            }).ToList();

            return Ok(new ServiceResultGetCardRankExpect<GetCardRankExpect> { Message = "0", CardRankExpect = result });
        }
        catch (Exception ex)
        {
            return Ok(new ServiceResultGetCardRankExpect<GetCardRankExpect>
            {
                Message = HtcMobileGuards.BuildErrorMessage(ex, "GetCardRankExpect", errParams),
                CardRankExpect = result
            });
        }
    }

    private static List<(string, string)> MakeErrParams(string controllerName) => new()
    {
        ("strControllerName", controllerName),
        ("dtimeSys", DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"))
    };
}
