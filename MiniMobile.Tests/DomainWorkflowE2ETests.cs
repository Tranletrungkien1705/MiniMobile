using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using ClosedXML.Excel;
using Xunit;

namespace MiniMobile.Tests;

/// <summary>
/// Full HTTP End-to-End Business Workflow tests for MiniMobile:
/// Guest 401 Gate -> Device/IMEI Inventory & Field Check-in -> Service Appointment & Repair Order Lifecycle ->
/// Vehicle Sales/Trade-in Deal & Loyalty Point Settlement -> Export (XLSX & PDF).
/// </summary>
public sealed class DomainWorkflowE2ETests(MobilePlatformWebFactory factory) : IClassFixture<MobilePlatformWebFactory>
{
    private readonly MobilePlatformWebFactory _factory = factory;

    [Fact]
    public async Task MobileWorkflow_DeviceInventory_RepairOrder_DealAndSettlement_Export_AndGuest401()
    {
        using var guest = _factory.CreateClient();
        using var admin = _factory.CreateRoleClient("Admin");

        // 0. Guest 401 gate on protected endpoints while /healthz remains anonymous
        Assert.Equal(HttpStatusCode.OK, (await guest.GetAsync("/healthz")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await guest.GetAsync("/api/v1/mobile/devices")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await guest.PostAsJsonAsync("/api/v1/mobile/devices", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await guest.PostAsJsonAsync("/api/ops/repair-orders", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await guest.PostAsJsonAsync("/api/ops/deals", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await guest.GetAsync("/api/v1/export/mobile.xlsx")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await guest.GetAsync("/api/v1/export/mobile.pdf")).StatusCode);

        // 1. Device / IMEI Inventory + Garage Vehicle + Field Check-in
        var deviceId = $"DEV-E2E-{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}";
        var devResp = await admin.PostAsJsonAsync("/api/v1/mobile/devices", new
        {
            DeviceId = deviceId,
            UserCode = "CVDV01",
            DealerCode = "HTC.HN01",
            Platform = "IOS",
            OsVersion = "18.2",
            AppVersion = "4.9.5",
            DeviceModel = "iPhone 16 Pro (IMEI-359900112233445)"
        });
        Assert.Equal(HttpStatusCode.OK, devResp.StatusCode);

        var devListResp = await admin.GetAsync($"/api/v1/mobile/devices?q={Uri.EscapeDataString(deviceId)}");
        Assert.Equal(HttpStatusCode.OK, devListResp.StatusCode);
        var devListJson = await devListResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(1, devListJson.GetProperty("itemCount").GetInt32());
        Assert.Equal("ACTIVE", devListJson.GetProperty("items")[0].GetProperty("MdmStatus").GetString());

        var plateNo = "30K-991.88";
        var vin = "KMH-E2E-2026-99188";
        var garageResp = await admin.PostAsJsonAsync("/api/ops/garage", new
        {
            CustomerName = "Trần E2E Mobile",
            CustomerMobile = "0903888999",
            PlateNo = plateNo,
            VIN = vin,
            ModelCode = "IONIQ5",
            OdometerKm = 18500
        });
        Assert.Equal(HttpStatusCode.OK, garageResp.StatusCode);

        var checkinResp = await admin.PostAsJsonAsync("/api/v1/mobile-gateway/field-checkin", new
        {
            PlateNo = plateNo,
            DealerCode = "HTC.HN01",
            DeviceId = deviceId,
            AdvisorCode = "CVDV01",
            OdometerKm = 18500,
            IdempotencyKey = $"CHK-{deviceId}"
        });
        Assert.Equal(HttpStatusCode.OK, checkinResp.StatusCode);
        var checkinJson = await checkinResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.StartsWith("GW-TR-", checkinJson.GetProperty("trace").GetProperty("TraceId").GetString());

        // 2. Repair Order Creation & Lifecycle (CRE -> INGA -> FNS -> PAID)
        var cardResp = await admin.PostAsJsonAsync("/api/ops/cards", new
        {
            CustomerName = "Trần E2E Mobile",
            CustomerMobile = "0903888999",
            PlateNo = plateNo,
            VIN = vin,
            ModelCode = "IONIQ5",
            CardType = "SILVER",
            PointAvail = 500,
            PointTotal = 500,
            PointsInThePeriod = 500,
            DealerCode = "HTC.HN01"
        });
        Assert.Equal(HttpStatusCode.OK, cardResp.StatusCode);
        var cardJson = await cardResp.Content.ReadFromJsonAsync<JsonElement>();
        var cardNo = cardJson.GetProperty("item").GetProperty("CardNo").GetString()!;

        var roResp = await admin.PostAsJsonAsync("/api/ops/repair-orders", new
        {
            CustomerName = "Trần E2E Mobile",
            CustomerMobile = "0903888999",
            PlateNo = plateNo,
            VIN = vin,
            ModelCode = "IONIQ5",
            DealerCode = "HTC.HN01",
            Price = 3000000,
            VAT = 10,
            StatusCode = "CRE"
        });
        Assert.Equal(HttpStatusCode.OK, roResp.StatusCode);
        var roJson = await roResp.Content.ReadFromJsonAsync<JsonElement>();
        var roid = roJson.GetProperty("item").GetProperty("ROID").GetString()!;

        Assert.Equal(HttpStatusCode.OK, (await admin.PutAsJsonAsync($"/api/ops/repair-orders/{roid}/advance", new { StatusCode = "INGA" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.PutAsJsonAsync($"/api/ops/repair-orders/{roid}/advance", new { StatusCode = "FNS" })).StatusCode);
        var paidResp = await admin.PutAsJsonAsync($"/api/ops/repair-orders/{roid}/advance", new { StatusCode = "PAID" });
        Assert.Equal(HttpStatusCode.OK, paidResp.StatusCode);
        var paidJson = await paidResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(100, paidJson.GetProperty("item").GetProperty("ProgressPct").GetInt32());
        Assert.Equal("PAID", paidJson.GetProperty("item").GetProperty("StatusCode").GetString());

        // 3. Trade-in / Vehicle Sales Deal & Loyalty Point Settlement
        var dealResp = await admin.PostAsJsonAsync("/api/ops/deals", new
        {
            CustomerName = "Trần E2E Mobile",
            CustomerMobile = "0903888999",
            PlateNo = plateNo,
            VIN = vin,
            ModelCode = "IONIQ5",
            ModelName = "Hyundai IONIQ 5 Exclusive (Trade-in Settlement)",
            DealerCode = "HTC.HN01"
        });
        Assert.Equal(HttpStatusCode.OK, dealResp.StatusCode);

        var addPtsResp = await admin.PutAsJsonAsync($"/api/ops/cards/{cardNo}/add-points", new
        {
            Points = 300,
            DealPointType = "TRADEIN_BONUS",
            RefCode = $"DEAL-{deviceId}"
        });
        Assert.Equal(HttpStatusCode.OK, addPtsResp.StatusCode);

        var redeemResp = await admin.PutAsJsonAsync($"/api/ops/cards/{cardNo}/redeem-points", new
        {
            Points = 200,
            RefCode = $"SETTLE-{deviceId}",
            DealerCode = "HTC.HN01",
            AmountValue = 200000
        });
        Assert.Equal(HttpStatusCode.OK, redeemResp.StatusCode);
        var redeemJson = await redeemResp.Content.ReadFromJsonAsync<JsonElement>();
        var remainingPoints = redeemJson.GetProperty("card").GetProperty("PointAvail").GetDouble();
        Assert.True(remainingPoints >= 600);

        var rankEvalResp = await admin.PostAsync("/api/v1/loyalty/rank-eval/run", null);
        Assert.Equal(HttpStatusCode.OK, rankEvalResp.StatusCode);

        // 4. Export XLSX & PDF
        var xlsxResp = await admin.GetAsync("/api/v1/export/mobile.xlsx");
        Assert.Equal(HttpStatusCode.OK, xlsxResp.StatusCode);
        var xlsxBytes = await xlsxResp.Content.ReadAsByteArrayAsync();
        Assert.True(xlsxBytes.Length > 1000);
        Assert.Equal(new byte[] { 0x50, 0x4B, 0x03, 0x04 }, xlsxBytes[..4]);
        using (var wb = new XLWorkbook(new MemoryStream(xlsxBytes)))
        {
            Assert.True(wb.Worksheets.Contains("Theo dõi RO - Xe"));
        }

        var pdfResp = await admin.GetAsync("/api/v1/export/mobile.pdf");
        Assert.Equal(HttpStatusCode.OK, pdfResp.StatusCode);
        var pdfBytes = await pdfResp.Content.ReadAsByteArrayAsync();
        Assert.True(pdfBytes.Length > 500);
        Assert.Equal("%PDF-", Encoding.ASCII.GetString(pdfBytes, 0, 5));
    }
}
