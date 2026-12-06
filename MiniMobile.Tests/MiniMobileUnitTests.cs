using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using MiniMobile.Controllers;
using MiniMobile.Data;
using MiniMobile.Models;
using MiniMobile.Services;
using Xunit;

namespace MiniMobile.Tests;

public class MiniMobileUnitTests
{
    private sealed class TestDbScope : IDisposable
    {
        public SqliteConnection Connection { get; }
        public AppDbContext Db { get; }

        public TestDbScope(bool initialize = true)
        {
            Connection = new SqliteConnection("Data Source=:memory:");
            Connection.Open();
            var opts = new DbContextOptionsBuilder<AppDbContext>()
                .UseSqlite(Connection)
                .Options;
            Db = new AppDbContext(opts);
            if (initialize) Seeder.Initialize(Db);
        }

        public void Dispose()
        {
            Db.Dispose();
            Connection.Dispose();
        }
    }

    private static CreateServiceAppInput ValidServiceAppInput() => new()
    {
        GwUserCode = HtcMobileGuards.DefaultGwUserCode,
        GwPassword = HtcMobileGuards.DefaultGwPassword,
        strCustomerName = "Nguyễn Văn Kiểm",
        strCustomerMobile = "0901234567",
        strCustomerIDCardNo = "001090001234",
        strCustomerAddress = "100 Cầu Giấy, Hà Nội",
        strPlateNo = "30K-999.88",
        strTradeMarkCode = "HYUNDAI",
        strModelCode = "TUCSON",
        strAppDateTime = "2026-10-15 09:30:00",
        strAppTime = "09:30",
        strCusRequest = "Bảo dưỡng định kỳ 20.000 km",
        strCVDVCode = "CVDV01",
        strDealerCode = "HTC.HN01"
    };

    private static T UnwrapOk<T>(ActionResult<T> actionResult)
    {
        var ok = Assert.IsType<OkObjectResult>(actionResult.Result);
        return Assert.IsType<T>(ok.Value);
    }

    [Theory]
    [InlineData("strCustomerName", "HTCMobileTVO_Ser_App_Create_Check_InvalidCustomerName")]
    [InlineData("strCustomerMobile", "HTCMobileTVO_Ser_App_Create_Check_InvalidCustomerMobile")]
    [InlineData("strCustomerAddress", "HTCMobileTVO_Ser_App_Create_Check_InvalidCustomerAddress")]
    [InlineData("strPlateNo", "HTCMobileTVO_Ser_App_Create_Check_InvalidPlateNo")]
    [InlineData("strTradeMarkCode", "HTCMobileTVO_Ser_App_Create_Check_InvalidTradeMarkCode")]
    [InlineData("strAppDateTime", "HTCMobileTVO_Ser_App_Create_Check_InvalidAppDateTime")]
    [InlineData("strAppTime", "HTCMobileTVO_Ser_App_Create_Check_InvalidAppTime")]
    [InlineData("strCusRequest", "HTCMobileTVO_Ser_App_Create_Check_InvalidCusRequest")]
    [InlineData("strDealerCode", "HTCMobileTVO_Ser_App_Create_Check_InvalidDealerCode")]
    public async Task CreateServiceApp_All9RequiredFieldGuards_ReturnExactSourceErrorCodes(string blankField, string expectedErrorCode)
    {
        using var scope = new TestDbScope();
        var beforeCount = await scope.Db.SerApps.CountAsync();
        var ctrl = new AppointmentServiceController(scope.Db);
        var input = ValidServiceAppInput();

        typeof(CreateServiceAppInput).GetProperty(blankField)!.SetValue(input, "");

        var resp = UnwrapOk(await ctrl.CreateServiceApp(input));

        Assert.Contains(expectedErrorCode, resp.Message);
        Assert.Null(resp.CreateServiceApp?.AppNo);
        Assert.Equal(beforeCount, await scope.Db.SerApps.CountAsync());
    }

    [Fact]
    public async Task CreateServiceApp_ValidPayload_PersistsAndRoundTripsViaGetAndConfirm()
    {
        using var scope = new TestDbScope();
        var ctrl = new AppointmentServiceController(scope.Db);
        var input = ValidServiceAppInput();

        var created = UnwrapOk(await ctrl.CreateServiceApp(input));
        Assert.Equal("0", created.Message);
        var appNo = created.CreateServiceApp?.AppNo;
        Assert.False(string.IsNullOrWhiteSpace(appNo));

        var getRes = Assert.IsType<OkObjectResult>(await ctrl.GetByAppNo(appNo!));
        var json = JsonSerializer.Serialize(getRes.Value);
        using var doc = JsonDocument.Parse(json);
        Assert.Equal("1", doc.RootElement.GetProperty("AppStatus").GetString());
        Assert.Equal("HYUNDAIME", doc.RootElement.GetProperty("Source").GetString());
        Assert.Equal("2026-10-15 09:30:00", doc.RootElement.GetProperty("AppDateTime").GetString());

        var confirmRes = Assert.IsType<OkObjectResult>(await ctrl.ConfirmServiceApp(appNo!));
        var confirmJson = JsonSerializer.Serialize(confirmRes.Value);
        Assert.Contains("\"AppStatus\":\"2\"", confirmJson);
    }

    [Fact]
    public async Task ServiceApp_Get_ReturnsOnlyAppStatus2AndItemCountAfterSlice()
    {
        using var scope = new TestDbScope();
        var ctrl = new AppointmentServiceController(scope.Db);

        // Tạo 1 lịch hẹn mới ở AppStatus='1' — không được lọt vào ServiceApp_Get
        var created = UnwrapOk(await ctrl.CreateServiceApp(ValidServiceAppInput()));
        Assert.Equal("0", created.Message);

        var res = UnwrapOk(await ctrl.ServiceApp_Get(new GetServiceAppInput
        {
            GwUserCode = HtcMobileGuards.DefaultGwUserCode,
            GwPassword = HtcMobileGuards.DefaultGwPassword,
            FromDate = "2020-01-01 00:00:00",
            ToDate = "2030-12-31 23:59:59",
            Count = 1
        }));

        Assert.Equal("0", res.Message);
        Assert.NotNull(res.Customers);
        Assert.Equal(1, res.Customers!.ItemCount);
        Assert.Single(res.Customers.Items);
        Assert.DoesNotContain(res.Customers.Items, x => x.AppNo == created.CreateServiceApp!.AppNo);
    }

    [Theory]
    [InlineData("%")]
    [InlineData("_")]
    public async Task AppointmentService_GetAndConfirm_WildcardInput_DoesNotMatchRows(string wildcard)
    {
        using var scope = new TestDbScope();
        var ctrl = new AppointmentServiceController(scope.Db);

        Assert.IsType<NotFoundObjectResult>(await ctrl.GetByAppNo(wildcard));
        Assert.IsType<NotFoundObjectResult>(await ctrl.ConfirmServiceApp(wildcard));
    }

    [Fact]
    public async Task Membership_ReqMemberRegisterSave_ForcesHyundaiAndPersists39ColsAnd3AttachGroups()
    {
        using var scope = new TestDbScope();
        var ctrl = new MembershipController(scope.Db);

        var saveRes = UnwrapOk(await ctrl.ReqMemberRegisterSave(new RQ_Req_MemberRegister
        {
            GwUserCode = HtcMobileGuards.DefaultGwUserCode,
            GwPassword = HtcMobileGuards.DefaultGwPassword,
            Req_MemberRegister = new Req_MemberRegister
            {
                ReqMemberRegisterCodeOS = "MMP20261201001",
                DLCodeRegis = "HTC.HN01",
                CustomerName = "Lê Thị Lan",
                CustomerPhoneNo = "0988112233",
                CustomerDateOfBirth = "1995-08-20",
                GenderCode = "F",
                GenderName = "Nữ",
                ProvinceCode = "01",
                ProvinceName = "Hà Nội",
                DistrictCode = "005",
                DistrictName = "Cầu Giấy",
                MemberNoIntro = "MB00001",
                CarNo = "30L-555.66",
                VIN = "RLUA241BBN0008899",
                TradeMarkName = "TOYOTA",
                ModelName = "Tucson 2026",
                Remark = "Kiểm tra lưu đủ 39 cột"
            },
            Lst_Req_MemberRegisterIDAttachFile = new List<Req_MemberRegisterIDAttachFile>
            {
                new() { FileType = "IMAGE", FileName = "cccd.jpg", FilePath = "/id/cccd.jpg" }
            },
            Lst_Req_MemberRegisterVehicleAttachFile = new List<Req_MemberRegisterVehicleAttachFile>
            {
                new() { FileType = "IMAGE", FileName = "dkx.jpg", FilePath = "/veh/dkx.jpg" }
            },
            Lst_Req_MemberRegisterAttachFile = new List<Req_MemberRegisterAttachFile>
            {
                new() { FileType = "PDF", FileName = "other.pdf", FilePath = "/oth/other.pdf" }
            }
        }));

        Assert.Equal("0", saveRes.Message);
        var codeSys = saveRes.Req_MemberRegister?.ReqMemberRegisterCodeSys;
        Assert.False(string.IsNullOrWhiteSpace(codeSys));

        var detailOk = Assert.IsType<OkObjectResult>(await ctrl.GetRegisterByCode(codeSys!));
        using var doc = JsonDocument.Parse(JsonSerializer.Serialize(detailOk.Value));
        var reg = doc.RootElement.GetProperty("Req_MemberRegister");
        Assert.Equal("HYUNDAI", reg.GetProperty("TradeMarkName").GetString());
        Assert.Equal("1995-08-20", reg.GetProperty("CustomerDateOfBirth").GetString());
        Assert.Equal("MB00001", reg.GetProperty("MemberNoIntro").GetString());
        Assert.Equal(1, doc.RootElement.GetProperty("Lst_Req_MemberRegisterIDAttachFile").GetArrayLength());
        Assert.Equal(1, doc.RootElement.GetProperty("Lst_Req_MemberRegisterVehicleAttachFile").GetArrayLength());
        Assert.Equal(1, doc.RootElement.GetProperty("Lst_Req_MemberRegisterAttachFile").GetArrayLength());
    }

    [Fact]
    public async Task Membership_WildcardQueriesAndLookups_DoNotLeakRows()
    {
        using var scope = new TestDbScope();
        var ctrl = new MembershipController(scope.Db);

        Assert.IsType<NotFoundObjectResult>(await ctrl.GetRegisterByCode("%"));

        var listStatusWildcard = Assert.IsType<OkObjectResult>(await ctrl.ListRegisters(q: null, status: "%"));
        using (var d1 = JsonDocument.Parse(JsonSerializer.Serialize(listStatusWildcard.Value)))
        {
            Assert.Equal(0, d1.RootElement.GetProperty("itemCount").GetInt32());
        }

        var listQWildcard = Assert.IsType<OkObjectResult>(await ctrl.ListRegisters(q: "%", status: null));
        using (var d2 = JsonDocument.Parse(JsonSerializer.Serialize(listQWildcard.Value)))
        {
            Assert.Equal(0, d2.RootElement.GetProperty("itemCount").GetInt32());
        }

        var updWildcard = UnwrapOk(await ctrl.ReqMemberRegisterUpdStatus(new RQ_Req_MemberRegister
        {
            GwUserCode = HtcMobileGuards.DefaultGwUserCode,
            GwPassword = HtcMobileGuards.DefaultGwPassword,
            Req_MemberRegister = new Req_MemberRegister
            {
                ReqMemberRegisterCodeSys = "%",
                ReqMemberRegisterStatus = "APPROVE"
            }
        }));
        Assert.False(updWildcard.Success);
        Assert.Equal("HyundaiMe.404", updWildcard.Message);
    }

    [Fact]
    public async Task Membership_ReqMemberRegisterUpdStatus_MapsVietnameseDescriptionsAndRejectsInvalid()
    {
        using var scope = new TestDbScope();
        var ctrl = new MembershipController(scope.Db);
        var existing = await scope.Db.ReqMemberRegisters.AsNoTracking().FirstAsync();

        var approve = UnwrapOk(await ctrl.ReqMemberRegisterUpdStatus(new RQ_Req_MemberRegister
        {
            GwUserCode = HtcMobileGuards.DefaultGwUserCode,
            GwPassword = HtcMobileGuards.DefaultGwPassword,
            Req_MemberRegister = new Req_MemberRegister
            {
                ReqMemberRegisterCodeSys = existing.ReqMemberRegisterCodeSys,
                ReqMemberRegisterStatus = "APPROVE"
            }
        }));
        Assert.True(approve.Success);
        Assert.Equal("Xử lý yêu cầu", approve.Data?.RT_Req_MemberRegister_HyundaiMe?.message);

        var invalid = UnwrapOk(await ctrl.ReqMemberRegisterUpdStatus(new RQ_Req_MemberRegister
        {
            GwUserCode = HtcMobileGuards.DefaultGwUserCode,
            GwPassword = HtcMobileGuards.DefaultGwPassword,
            Req_MemberRegister = new Req_MemberRegister
            {
                ReqMemberRegisterCodeSys = existing.ReqMemberRegisterCodeSys,
                ReqMemberRegisterStatus = "UNKNOWN_STATUS"
            }
        }));
        Assert.False(invalid.Success);
        Assert.Equal("HyundaiMe.400", invalid.Message);
    }

    [Theory]
    [InlineData("%")]
    [InlineData("_")]
    public async Task HTCReport_GetUpgradeCardConditions_WildcardMemberNo_ReturnsZero(string wildcard)
    {
        using var scope = new TestDbScope();
        var ctrl = new HTCReportController(scope.Db);

        var wildRes = UnwrapOk(await ctrl.GetUpgradeCardConditions(new MembershipUpgradeCardsInput
        {
            GwUserCode = HtcMobileGuards.DefaultGwUserCode,
            GwPassword = HtcMobileGuards.DefaultGwPassword,
            MemberNo = wildcard,
            FromDate = "2020-01-01 00:00:00",
            ToDate = "2030-12-31 23:59:59"
        }));
        Assert.Equal("0", wildRes.Message);
        Assert.Equal(0, wildRes.MembershipMembers!.ItemCount);

        var validMember = await scope.Db.CrdMembers.AsNoTracking().FirstAsync();
        var exactRes = UnwrapOk(await ctrl.GetUpgradeCardConditions(new MembershipUpgradeCardsInput
        {
            GwUserCode = HtcMobileGuards.DefaultGwUserCode,
            GwPassword = HtcMobileGuards.DefaultGwPassword,
            MemberNo = validMember.MemberNo.ToLowerInvariant(),
            FromDate = "2020-01-01 00:00:00",
            ToDate = "2030-12-31 23:59:59"
        }));
        Assert.True(exactRes.MembershipMembers!.ItemCount >= 1);
    }

    [Theory]
    [InlineData("%")]
    [InlineData("_")]
    public async Task HTCReport_GetMemberDiscountTransactions_WildcardMemberNo_ReturnsZero(string wildcard)
    {
        using var scope = new TestDbScope();
        var ctrl = new HTCReportController(scope.Db);

        var wildRes = UnwrapOk(await ctrl.GetMemberDiscountTransactions(new MembershipUpgradeCardsInput
        {
            GwUserCode = HtcMobileGuards.DefaultGwUserCode,
            GwPassword = HtcMobileGuards.DefaultGwPassword,
            MemberNo = wildcard,
            FromDate = "2020-01-01 00:00:00",
            ToDate = "2030-12-31 23:59:59"
        }));
        Assert.Equal("0", wildRes.Message);
        Assert.Equal(0, wildRes.MemberDiscountTransactions!.ItemCount);

        var validTx = await scope.Db.CrdMemberDiscountTransactions.AsNoTracking()
            .FirstAsync(x => x.MemberNo != null);
        var exactRes = UnwrapOk(await ctrl.GetMemberDiscountTransactions(new MembershipUpgradeCardsInput
        {
            GwUserCode = HtcMobileGuards.DefaultGwUserCode,
            GwPassword = HtcMobileGuards.DefaultGwPassword,
            MemberNo = validTx.MemberNo!.ToLowerInvariant(),
            FromDate = "2020-01-01 00:00:00",
            ToDate = "2030-12-31 23:59:59"
        }));
        Assert.True(exactRes.MemberDiscountTransactions!.ItemCount >= 1);
    }

    [Fact]
    public async Task HTCReport_GetServiceReminders_KeepsLatestRoPerPlateAndDealer()
    {
        using var scope = new TestDbScope();
        var ctrl = new HTCReportController(scope.Db);

        // Thêm 2 RO cùng biển số & đại lý: RO cũ có ReminderMaintanceDate='2026-10-20', RO mới nhất có '2026-11-01'
        scope.Db.SerRos.AddRange(
            new SerRoEntity
            {
                ROID = "99001", RoNumericId = 99001, RONo = "RO-99001",
                PlateNo = "30Z-123.45", DealerCode = "HTC.HN01",
                ReminderMaintanceDate = "2026-10-20", StatusCode = "FNS", IsReRepair = "0"
            },
            new SerRoEntity
            {
                ROID = "99002", RoNumericId = 99002, RONo = "RO-99002",
                PlateNo = "30Z-123.45", DealerCode = "HTC.HN01",
                ReminderMaintanceDate = "2026-11-01", StatusCode = "FNS", IsReRepair = "0"
            });
        await scope.Db.SaveChangesAsync();

        var oldDateRes = UnwrapOk(await ctrl.GetServiceReminders(new GetServiceRemindersInput
        {
            GwUserCode = HtcMobileGuards.DefaultGwUserCode,
            GwPassword = HtcMobileGuards.DefaultGwPassword,
            Date = "2026-10-20"
        }));
        Assert.DoesNotContain(oldDateRes.ServiceReminders!.Items, x => x.PlateNo == "30Z-123.45");

        var latestDateRes = UnwrapOk(await ctrl.GetServiceReminders(new GetServiceRemindersInput
        {
            GwUserCode = HtcMobileGuards.DefaultGwUserCode,
            GwPassword = HtcMobileGuards.DefaultGwPassword,
            Date = "2026-11-01"
        }));
        Assert.Contains(latestDateRes.ServiceReminders!.Items, x => x.ROID == "99002");
    }

    [Fact]
    public async Task HTCReport_UsedService_Points_SerRo_And_MembershipCards_ReturnExpectedData()
    {
        using var scope = new TestDbScope();
        var ctrl = new HTCReportController(scope.Db);

        var used = UnwrapOk(await ctrl.GetCustomersUsedService(new CustomersUsedServiceInput
        {
            GwUserCode = HtcMobileGuards.DefaultGwUserCode,
            GwPassword = HtcMobileGuards.DefaultGwPassword,
            FromDate = "2020-01-01 00:00:00",
            ToDate = "2030-12-31 23:59:59"
        }));
        Assert.Equal("0", used.Message);
        Assert.True(used.Ser_Customer!.ItemCount >= 1);

        var pts = UnwrapOk(await ctrl.GetPointsHistory(new GetPointsHistoryInput
        {
            GwUserCode = HtcMobileGuards.DefaultGwUserCode,
            GwPassword = HtcMobileGuards.DefaultGwPassword,
            FromDate = "2020-01-01 00:00:00",
            ToDate = "2030-12-31 23:59:59"
        }));
        Assert.Equal("0", pts.Message);
        Assert.All(pts.PointsHistory!.Items, x =>
            Assert.True(x.PointChTotal > 0 || Math.Abs(x.AmountChTotal) > 0 || Math.Abs(x.DiscountAmount) > 0));

        var serRo = UnwrapOk(await ctrl.GetSerRoService(new GetSerRoServiceInput
        {
            GwUserCode = HtcMobileGuards.DefaultGwUserCode,
            GwPassword = HtcMobileGuards.DefaultGwPassword,
            FromDate = "2020-01-01 00:00:00",
            ToDate = "2030-12-31 23:59:59"
        }));
        Assert.Equal("0", serRo.Message);
        Assert.True(serRo.SerRoService!.ItemCount >= 1);
        Assert.All(serRo.SerRoService.Items, x => Assert.StartsWith("BG-", x.RONo));

        var cards = UnwrapOk(await ctrl.GetMembershipCards(new MembershipCardsInput
        {
            GwUserCode = HtcMobileGuards.DefaultGwUserCode,
            GwPassword = HtcMobileGuards.DefaultGwPassword,
            FromDate = "2020-01-01 00:00:00",
            ToDate = "2030-12-31 23:59:59",
            Count = 1
        }));
        Assert.Equal("0", cards.Message);
        Assert.Single(cards.MembershipCards!.Items);
        Assert.True(cards.MembershipCards.ItemCount >= cards.MembershipCards.Items.Count);
    }

    [Fact]
    public async Task HtcHmobile_AllActionsAndAuthGuard_WorkAsExpected()
    {
        using var scope = new TestDbScope();
        var ctrl = new HtcHmobileController(scope.Db);

        var badAuth = UnwrapOk(await ctrl.GetNewsFromHTCWebsite(new GetNewsFromHTCWebsiteInput
        {
            GwUserCode = "WRONG",
            GwPassword = "WRONG"
        }));
        Assert.Equal(HtcMobileGuards.ErrGatewayAuthFailed, badAuth.Message);

        var webNews = UnwrapOk(await ctrl.GetNewsFromHTCWebsite(new GetNewsFromHTCWebsiteInput
        {
            GwUserCode = HtcMobileGuards.DefaultGwUserCode,
            GwPassword = HtcMobileGuards.DefaultGwPassword
        }));
        Assert.Equal("0", webNews.Message);
        Assert.True(webNews.News!.ItemCount >= 1);

        var fees = UnwrapOk(await ctrl.GetFees(new GetFeesFromHTCWebsiteInput
        {
            GwUserCode = HtcMobileGuards.DefaultGwUserCode,
            GwPassword = HtcMobileGuards.DefaultGwPassword
        }));
        Assert.Equal("0", fees.Message);
        Assert.True(fees.AreaFees!.ItemCount >= 1);

        var cars = UnwrapOk(await ctrl.GetCars(new GetCarsFromHTCWebsiteInput
        {
            GwUserCode = HtcMobileGuards.DefaultGwUserCode,
            GwPassword = HtcMobileGuards.DefaultGwPassword
        }));
        Assert.Equal("0", cars.Message);
        Assert.True(cars.Cars!.ItemCount >= 1);

        var imgs = UnwrapOk(await ctrl.Get360Images(new GetImages360FromHTCWebsiteInput
        {
            GwUserCode = HtcMobileGuards.DefaultGwUserCode,
            GwPassword = HtcMobileGuards.DefaultGwPassword
        }));
        Assert.Equal("0", imgs.Message);
        Assert.True(imgs.Images360!.ItemCount >= 1);

        var tabletNews = UnwrapOk(await ctrl.GetNewsFromHTCTablet(new GetNewsFromHTCTabletInput
        {
            GwUserCode = HtcMobileGuards.DefaultGwUserCode,
            GwPassword = HtcMobileGuards.DefaultGwPassword
        }));
        Assert.Equal("0", tabletNews.Message);
        Assert.True(tabletNews.News!.ItemCount >= 1);
    }

    [Fact]
    public async Task Seeder_MigrateSqliteAuto_IdempotentOnLegacyDbMissingTablesAndColumns()
    {
        using var scope = new TestDbScope(initialize: false);

        // Tạo bảng Ser_App kiểu cũ thiếu cột Source, CVDVName, CustomerIDCardNo và thiếu toàn bộ 21 bảng còn lại
        using (var cmd = scope.Connection.CreateCommand())
        {
            cmd.CommandText = """
                CREATE TABLE "Ser_App" (
                    "Id" INTEGER PRIMARY KEY AUTOINCREMENT,
                    "AppCode" TEXT NOT NULL DEFAULT '',
                    "AppNo" TEXT NOT NULL DEFAULT '',
                    "AppStatus" TEXT NOT NULL DEFAULT '1',
                    "PlateNo" TEXT NOT NULL DEFAULT '',
                    "DealerCode" TEXT NOT NULL DEFAULT ''
                );
                """;
            cmd.ExecuteNonQuery();
        }

        // Gọi Initialize 2 lần liên tiếp để kiểm tra idempotent
        Seeder.Initialize(scope.Db);
        Seeder.Initialize(scope.Db);

        var cols = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        using (var pragma = scope.Connection.CreateCommand())
        {
            pragma.CommandText = "PRAGMA table_info(\"Ser_App\")";
            using var r = pragma.ExecuteReader();
            while (r.Read()) cols.Add(r.GetString(1));
        }

        Assert.Contains("Source", cols);
        Assert.Contains("CVDVName", cols);
        Assert.Contains("CustomerIDCardNo", cols);
        Assert.True(await scope.Db.SerApps.CountAsync() >= 1);
        Assert.True(await scope.Db.ReqMemberRegisters.CountAsync() >= 1);
    }

    [Fact]
    public async Task Appointment_And_Membership_And_MobileOps_Workflow_RoundTrips()
    {
        using var scope = new TestDbScope();
        var appCtrl = new AppointmentServiceController(scope.Db);
        var memCtrl = new MembershipController(scope.Db);
        var opsCtrl = new MobileOpsController(scope.Db);

        var created = UnwrapOk(await appCtrl.CreateServiceApp(ValidServiceAppInput()));
        var appNo = created.CreateServiceApp!.AppNo!;
        var listAll = Assert.IsType<OkObjectResult>(await appCtrl.ListAllServiceApps(q: "Nguyễn Văn Kiểm", status: "1"));
        using (var d = JsonDocument.Parse(JsonSerializer.Serialize(listAll.Value)))
        {
            Assert.True(d.RootElement.GetProperty("itemCount").GetInt32() >= 1);
        }

        Assert.IsType<OkObjectResult>(await appCtrl.UpdateServiceApp(appNo, new CreateServiceAppInput { strCusRequest = "Cập nhật yêu cầu" }));
        Assert.IsType<OkObjectResult>(await appCtrl.CancelServiceApp(appNo));
        Assert.IsType<OkObjectResult>(await appCtrl.DeleteServiceApp(appNo));

        var firstReg = await scope.Db.ReqMemberRegisters.AsNoTracking().FirstAsync();
        var syncRes = Assert.IsType<OkObjectResult>(await memCtrl.SyncRegisterToDms(firstReg.ReqMemberRegisterCodeSys));
        using (var sd = JsonDocument.Parse(JsonSerializer.Serialize(syncRes.Value)))
        {
            Assert.Equal("1", sd.RootElement.GetProperty("item").GetProperty("FlagIsSyncDMS").GetString());
        }

        var dash = Assert.IsType<OkObjectResult>(await opsCtrl.GetDashboard());
        using (var dd = JsonDocument.Parse(JsonSerializer.Serialize(dash.Value)))
        {
            Assert.True(dd.RootElement.GetProperty("kpis").GetProperty("cardCount").GetInt32() >= 1);
        }

        var pickers = Assert.IsType<OkObjectResult>(await opsCtrl.GetPickers());
        using (var pd = JsonDocument.Parse(JsonSerializer.Serialize(pickers.Value)))
        {
            Assert.True(pd.RootElement.GetProperty("dealers").GetArrayLength() >= 3);
            Assert.True(pd.RootElement.GetProperty("models").GetArrayLength() >= 2);
        }

        var roRes = Assert.IsType<OkObjectResult>(await opsCtrl.CreateRepairOrder(new SerRoEntity
        {
            CustomerName = "Khách Test RO",
            PlateNo = "30A-777.88",
            DealerCode = "HTC.HN01",
            ModelCode = "TUCSON",
            Price = 2000000
        }));
        using var rd = JsonDocument.Parse(JsonSerializer.Serialize(roRes.Value));
        var roid = rd.RootElement.GetProperty("item").GetProperty("ROID").GetString()!;
        Assert.IsType<OkObjectResult>(await opsCtrl.UpdateRepairOrderStatus(roid, new StatusUpdateDto("FNS")));
        Assert.IsType<OkObjectResult>(await opsCtrl.DeleteRepairOrder(roid));
    }

    [Fact]
    public async Task Seeder_EnrichedEnterpriseCounts_And_DashboardCharts_And_DbUtil_WorkCorrectly()
    {
        using var scope = new TestDbScope();

        Assert.True(await scope.Db.SerApps.CountAsync() >= 12);
        Assert.True(await scope.Db.ReqMemberRegisters.CountAsync() >= 10);
        Assert.True(await scope.Db.ReqMemberRegisterAttachFiles.CountAsync() >= 30);
        Assert.True(await scope.Db.SerRos.CountAsync() >= 12);
        Assert.True(await scope.Db.CrdCards.CountAsync() >= 12);
        Assert.True(await scope.Db.CrdCardTransactions.CountAsync() >= 12);
        Assert.True(await scope.Db.DlsDealCustomers.CountAsync() >= 10);
        Assert.True(await scope.Db.HtcWebProducts.CountAsync() >= 8);
        Assert.True(await scope.Db.HtcWebNews.CountAsync() >= 8);

        var opsCtrl = new MobileOpsController(scope.Db);
        var dash = Assert.IsType<OkObjectResult>(await opsCtrl.GetDashboard());
        using var dd = JsonDocument.Parse(JsonSerializer.Serialize(dash.Value));
        Assert.Equal(6, dd.RootElement.GetProperty("opsVolumeSeries").GetArrayLength());
        Assert.Equal(3, dd.RootElement.GetProperty("cardRankBreakdown").GetArrayLength());

        Assert.True(DbUtil.IsPostgres("postgresql://user:pass@ep-demo.neon.tech/neondb?sslmode=require"));
        Assert.False(DbUtil.IsPostgres("Data Source=minimobile.db"));
        var npgsql = DbUtil.ToNpgsql("postgres://u1:p%40ss@ep-demo.neon.tech:5432/minimobile?sslmode=require");
        Assert.Contains("Host=ep-demo.neon.tech", npgsql);
        Assert.Contains("Password=p@ss", npgsql);
    }
}
