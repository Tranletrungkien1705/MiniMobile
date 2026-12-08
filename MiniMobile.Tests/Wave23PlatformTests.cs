using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using MiniMobile.Controllers;
using MiniMobile.Data;
using MiniMobile.Models;
using MiniMobile.Services;
using Xunit;

namespace MiniMobile.Tests;

public class Wave23PlatformTests
{
    private sealed class TestScope : IDisposable
    {
        public SqliteConnection Conn { get; }
        public AppDbContext Db { get; }
        public IMobileExportService ExportSvc { get; }

        public TestScope()
        {
            Conn = new SqliteConnection("DataSource=:memory:");
            Conn.Open();
            var opts = new DbContextOptionsBuilder<AppDbContext>().UseSqlite(Conn).Options;
            Db = new AppDbContext(opts);
            Seeder.Initialize(Db);
            ExportSvc = new MobileExportService(Db);
        }

        public void Dispose()
        {
            Db.Dispose();
            Conn.Dispose();
        }
    }

    private static MobilePlatformController NewPlatformCtrl(TestScope scope) => new(scope.Db, scope.ExportSvc)
    {
        ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
    };

    [Fact]
    public async Task FieldMobileGateway_CheckinAndIdempotentCapture_Work()
    {
        using var scope = new TestScope();
        var ctrl = NewPlatformCtrl(scope);

        var checkin = Assert.IsType<OkObjectResult>(await ctrl.FieldCheckin(new MobilePlatformController.FieldCheckinDto(
            "30K-888.66", "HTC.HN01", "DEV-HN01-IP15-01", "CVDV01", 6500, "CHK-01")));
        var chkJson = JsonSerializer.Serialize(checkin.Value);
        Assert.Contains("GW-TR-", chkJson);
        Assert.Contains("RC-2026-EV01", chkJson); // VIN/Plate recall alert surfaced!

        var cap1 = Assert.IsType<OkObjectResult>(await ctrl.FieldCapture(new MobilePlatformController.FieldCaptureDto(
            "Nguyễn Field Test", "0901222333", "IONIQ5", "HTC.HN01", "DEV-HN01-IPAD-02", "SALES_APP", "IDEM-KEY-123")));
        using var d1 = JsonDocument.Parse(JsonSerializer.Serialize(cap1.Value));
        Assert.False(d1.RootElement.GetProperty("deduplicated").GetBoolean());

        var countAfter1 = await scope.Db.CrmTestDrives.CountAsync();

        var cap2 = Assert.IsType<OkObjectResult>(await ctrl.FieldCapture(new MobilePlatformController.FieldCaptureDto(
            "Nguyễn Field Test", "0901222333", "IONIQ5", "HTC.HN01", "DEV-HN01-IPAD-02", "SALES_APP", "IDEM-KEY-123")));
        using var d2 = JsonDocument.Parse(JsonSerializer.Serialize(cap2.Value));
        Assert.True(d2.RootElement.GetProperty("deduplicated").GetBoolean());
        Assert.Equal(countAfter1, await scope.Db.CrmTestDrives.CountAsync());
    }

    [Fact]
    public async Task DeviceMdmLock_And_OfflineSyncConflictResolution_Work()
    {
        using var scope = new TestScope();
        var ctrl = NewPlatformCtrl(scope);

        var reg = Assert.IsType<OkObjectResult>(await ctrl.RegisterDevice(new MobDeviceRegistryEntity
        {
            DeviceId = "DEV-TEST-01",
            UserCode = "CVDV01",
            DealerCode = "HTC.HN01",
            Platform = "IOS",
            DeviceModel = "iPhone 16 Pro"
        }));
        using var rdoc = JsonDocument.Parse(JsonSerializer.Serialize(reg.Value));
        var devIdInt = rdoc.RootElement.GetProperty("item").GetProperty("Id").GetInt32();

        Assert.IsType<OkObjectResult>(await ctrl.UpdateDeviceMdmStatus(devIdInt, new MobilePlatformController.MdmStatusDto("LOCKED")));

        var blocked = Assert.IsType<ObjectResult>(await ctrl.FieldCheckin(new MobilePlatformController.FieldCheckinDto(
            "30G-123.45", "HTC.HN01", "DEV-TEST-01", "CVDV01", 10000, null)));
        Assert.Equal(403, blocked.StatusCode);

        var sc = Assert.IsType<OkObjectResult>(await ctrl.SubmitOfflineSync(new MobSyncConflictEntity
        {
            DeviceId = "DEV-TEST-01",
            EntityName = "Ser_RO",
            RecordKey = "RO-TEST-99",
            ClientVersion = 1,
            ServerVersion = 2
        }));
        using var scDoc = JsonDocument.Parse(JsonSerializer.Serialize(sc.Value));
        var scId = scDoc.RootElement.GetProperty("item").GetProperty("Id").GetInt32();

        var resolved = Assert.IsType<OkObjectResult>(await ctrl.ResolveSyncConflict(scId, new MobilePlatformController.ResolveConflictDto("MERGED", "QA Tester")));
        Assert.Contains("MERGED", JsonSerializer.Serialize(resolved.Value));
    }

    [Fact]
    public async Task AppReleases_CrashTelemetry_And_DealerKpiConsole_Work()
    {
        using var scope = new TestScope();
        var ctrl = NewPlatformCtrl(scope);

        var rel = Assert.IsType<OkObjectResult>(await ctrl.CreateRelease(new MobAppReleaseEntity
        {
            Platform = "ANDROID",
            VersionName = "4.9.5",
            BuildNumber = 4950,
            RolloutPercent = 25,
            ReleaseStage = "STAGED_25"
        }));
        using var relDoc = JsonDocument.Parse(JsonSerializer.Serialize(rel.Value));
        var relId = relDoc.RootElement.GetProperty("item").GetProperty("Id").GetInt32();

        var promoted = Assert.IsType<OkObjectResult>(await ctrl.UpdateRelease(relId, new MobilePlatformController.UpdateReleaseDto(100, "PROD_100", true)));
        Assert.Contains("PROD_100", JsonSerializer.Serialize(promoted.Value));

        var tel = Assert.IsType<OkObjectResult>(await ctrl.RecordTelemetry(new MobCrashTelemetryEntity
        {
            Platform = "ANDROID",
            ScreenName = "Showroom360",
            ErrorSummary = "OutOfMemory fallback test"
        }));
        using var telDoc = JsonDocument.Parse(JsonSerializer.Serialize(tel.Value));
        var telId = telDoc.RootElement.GetProperty("item").GetProperty("Id").GetInt32();
        Assert.IsType<OkObjectResult>(await ctrl.ResolveTelemetry(telId));

        var kpi = Assert.IsType<OkObjectResult>(await ctrl.GetDealerKpiConsole());
        Assert.Contains("HTC.HN01", JsonSerializer.Serialize(kpi.Value));
    }

    [Fact]
    public async Task Showroom_EvZeroStampDuty_And_TestDrive_Work()
    {
        using var scope = new TestScope();
        var ctrl = NewPlatformCtrl(scope);

        var ioniqCar = await scope.Db.HtcWebProducts.AsNoTracking().FirstAsync(x => x.ModelCode == "IONIQ5");
        Assert.Equal("BEV", ioniqCar.FuelType);
        var ioniqVer = await scope.Db.HtcWebVersions.AsNoTracking().FirstAsync(v => v.CarId == ioniqCar.Id);
        var hanoiArea = await scope.Db.HtcWebLocationDiscounts.AsNoTracking().FirstAsync(a => a.Name == "Hà Nội");

        var qtEvRes = Assert.IsType<OkObjectResult>(await ctrl.CreateQuotation(new MobilePlatformController.CreateQuotationDto(
            "Khách EV Hà Nội", "0909000111", ioniqVer.Id, hanoiArea.Id, "HTC.HN01", null)));
        using var qtEvDoc = JsonDocument.Parse(JsonSerializer.Serialize(qtEvRes.Value));
        var qtItem = qtEvDoc.RootElement.GetProperty("item");
        Assert.Equal("BEV", qtItem.GetProperty("FuelType").GetString());
        Assert.Equal(0, qtItem.GetProperty("StampDutyRate").GetInt32());
        Assert.Equal(0m, qtItem.GetProperty("StampDutyAmount").GetDecimal());

        var tucsonCar = await scope.Db.HtcWebProducts.AsNoTracking().FirstAsync(x => x.ModelCode == "TUCSON");
        var tucsonVer = await scope.Db.HtcWebVersions.AsNoTracking().FirstAsync(v => v.CarId == tucsonCar.Id);
        var qtIceRes = Assert.IsType<OkObjectResult>(await ctrl.CreateQuotation(new MobilePlatformController.CreateQuotationDto(
            "Khách ICE Hà Nội", "0909000222", tucsonVer.Id, hanoiArea.Id, "HTC.HN01", null)));
        using var qtIceDoc = JsonDocument.Parse(JsonSerializer.Serialize(qtIceRes.Value));
        Assert.Equal(12, qtIceDoc.RootElement.GetProperty("item").GetProperty("StampDutyRate").GetInt32());

        var td = Assert.IsType<OkObjectResult>(await ctrl.CreateTestDrive(new CrmTestDriveEntity
        {
            CustomerName = "Phạm Văn Lái Thử",
            ModelCode = "IONIQ5"
        }));
        using var tdDoc = JsonDocument.Parse(JsonSerializer.Serialize(td.Value));
        var tdId = tdDoc.RootElement.GetProperty("item").GetProperty("Id").GetInt32();
        Assert.IsType<OkObjectResult>(await ctrl.UpdateTestDriveStatus(tdId, new MobilePlatformController.DecisionDto("CONFIRMED")));
    }

    [Fact]
    public async Task Workshop_Details_Supplement_Qc_Void_And_AutoVoc_Work()
    {
        using var scope = new TestScope();
        var plat = NewPlatformCtrl(scope);
        var ops = new MobileOpsController(scope.Db);

        var ro = await scope.Db.SerRos.FirstAsync(r => r.StatusCode != "PAID");

        Assert.IsType<OkObjectResult>(await plat.AddRoDetail(ro.ROID, new SerRoDetailEntity
        {
            LineType = "PART",
            ItemCode = "PT-OIL-5W30",
            ItemName = "Dầu động cơ 5W30",
            Qty = 1,
            UnitPrice = 920000m,
            VatRate = 10
        }));

        var sup = Assert.IsType<OkObjectResult>(await plat.CreateSupplement(ro.ROID, new SerRoSupplementEntity
        {
            Description = "Thay lọc gió động cơ",
            Amount = 400000m
        }));
        using var sDoc = JsonDocument.Parse(JsonSerializer.Serialize(sup.Value));
        var supId = sDoc.RootElement.GetProperty("item").GetProperty("Id").GetInt32();
        Assert.IsType<OkObjectResult>(await plat.DecideSupplement(supId, new MobilePlatformController.DecisionDto("APPROVED")));

        var qc = Assert.IsType<OkObjectResult>(await plat.SaveQcChecklist(ro.ROID, new SerRoQcChecklistEntity
        {
            TorqueCheckOk = true,
            TirePressureOk = true,
            EngineBayCleanOk = true,
            NoDtcFaultOk = true,
            InspectorName = "KTV Trưởng",
            QcResult = "PASS"
        }));
        Assert.Contains("CEND", JsonSerializer.Serialize(qc.Value));

        // Low CSAT rating <= 3.0 automatically creates VOC Ticket + Outbox alert
        var lowCsat = Assert.IsType<OkObjectResult>(await ops.CreateCsatReview(new SerCsatReviewEntity
        {
            ROID = ro.ROID,
            RONo = ro.RONo,
            Rating = 2.5,
            ServiceSpeed = "Chậm trễ",
            FeedbackNote = "Chờ rửa xe lâu"
        }));
        using var csDoc = JsonDocument.Parse(JsonSerializer.Serialize(lowCsat.Value));
        var vocId = csDoc.RootElement.GetProperty("vocTicket").GetProperty("Id").GetInt32();
        Assert.IsType<OkObjectResult>(await plat.ResolveVocTicket(vocId, new MobilePlatformController.ResolveVocDto("Quá tải khoang rửa", "Tặng thẻ rửa xe miễn phí")));

        // Cannot void PAID RO, can void non-PAID RO
        var paidRo = new SerRoEntity
        {
            ROID = "9999", RONo = "RO-PAID-TEST", CustomerName = "Test Paid", PlateNo = "30X-999.99",
            StatusCode = "PAID", ROType = "BDD", ExpenseType = "ROREPAIR", Price = 1000000, Quantity = 1, Factor = 1, VAT = 10
        };
        scope.Db.SerRos.Add(paidRo);
        await scope.Db.SaveChangesAsync();
        Assert.IsType<BadRequestObjectResult>(await plat.VoidRepairOrder(paidRo.ROID, new MobilePlatformController.VoidRoDto("Test")));
        Assert.IsType<OkObjectResult>(await plat.VoidRepairOrder(ro.ROID, new MobilePlatformController.VoidRoDto("Khách dời lịch")));
    }

    [Fact]
    public async Task Loyalty_MakerChecker_PointReversal_RankEval_And_ReferralIntro_Work()
    {
        using var scope = new TestScope();
        var plat = NewPlatformCtrl(scope);
        var memCtrl = new MembershipController(scope.Db);

        var card = await scope.Db.CrdCards.AsNoTracking().FirstAsync(c => c.CardStatus == "ACTIVE");
        var ptsBefore = card.PointAvail;

        // Maker-Checker
        var adj = Assert.IsType<OkObjectResult>(await plat.CreatePointAdjust(new CrdPointAdjustReqEntity
        {
            CardNo = card.CardNo,
            PointsDelta = 300,
            Reason = "Thưởng sự kiện"
        }));
        using var aDoc = JsonDocument.Parse(JsonSerializer.Serialize(adj.Value));
        var adjId = aDoc.RootElement.GetProperty("item").GetProperty("Id").GetInt32();
        Assert.IsType<OkObjectResult>(await plat.DecidePointAdjust(adjId, new MobilePlatformController.DecisionDto("APPROVED", "CRM Manager")));

        var afterCard = await scope.Db.CrdCards.AsNoTracking().FirstAsync(c => c.CardNo == card.CardNo);
        Assert.Equal(ptsBefore + 300, afterCard.PointAvail);

        // Reverse transaction created by Maker-Checker
        var adjTx = await scope.Db.CrdCardTransactions.AsNoTracking().FirstAsync(t => t.CardNo == card.CardNo && t.DealPointType == "MANUAL_ADJUST");
        Assert.IsType<OkObjectResult>(await plat.ReversePoints(adjTx.AutoId));
        var afterRev = await scope.Db.CrdCards.AsNoTracking().FirstAsync(c => c.CardNo == card.CardNo);
        Assert.Equal(ptsBefore, afterRev.PointAvail);
        // Double reversal blocked
        Assert.IsType<BadRequestObjectResult>(await plat.ReversePoints(adjTx.AutoId));

        // Rank Eval runs cleanly
        Assert.IsType<OkObjectResult>(await plat.RunRankEvaluation());

        // Referral bonus on SyncRegisterToDms when MemberNoIntro is populated
        var pendingWithIntro = await scope.Db.ReqMemberRegisters.AsNoTracking()
            .FirstAsync(r => r.ReqMemberRegisterStatus == "PENDING" && !string.IsNullOrEmpty(r.MemberNoIntro));
        var introCard = await scope.Db.CrdCards.AsNoTracking().FirstAsync(c => c.MemberNo == pendingWithIntro.MemberNoIntro);
        var introBefore = introCard.PointAvail;

        Assert.IsType<OkObjectResult>(await memCtrl.SyncRegisterToDms(pendingWithIntro.ReqMemberRegisterCodeSys));
        var introAfter = await scope.Db.CrdCards.AsNoTracking().FirstAsync(c => c.CardNo == introCard.CardNo);
        Assert.Equal(introBefore + 100, introAfter.PointAvail);
    }

    [Theory]
    [InlineData("appointments")]
    [InlineData("workshop-revenue")]
    [InlineData("workshop-sla")]
    [InlineData("warranty-aging")]
    [InlineData("retention")]
    [InlineData("loyalty-liability")]
    [InlineData("rank-migration")]
    [InlineData("csat-voc")]
    [InlineData("showroom-funnel")]
    [InlineData("sync-audit")]
    public async Task All10BiReports_And_PdfSharpCoreExports_Succeed(string key)
    {
        using var scope = new TestScope();
        var ctrl = NewPlatformCtrl(scope);

        var dataRes = Assert.IsType<OkObjectResult>(await ctrl.GetBiReport(key));
        Assert.NotNull(dataRes.Value);

        var xlsx = Assert.IsType<FileContentResult>(await ctrl.ExportBiReport(key, "xlsx"));
        Assert.Equal(new byte[] { 0x50, 0x4B, 0x03, 0x04 }, xlsx.FileContents[..4]);

        var pdf = Assert.IsType<FileContentResult>(await ctrl.ExportBiReport(key, "pdf"));
        Assert.Equal("%PDF-", Encoding.ASCII.GetString(pdf.FileContents, 0, 5));
    }
}
