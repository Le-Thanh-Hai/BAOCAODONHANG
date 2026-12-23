"""Kiểm thử trên trình duyệt Chromium, dùng D1 cục bộ vừa chạy bộ test API."""
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

origin = os.environ["TEST_ORIGIN"]
password = os.environ["TEST_NEW_PASSWORD"]
artifact = Path(os.environ.get("TEST_OUTPUT") or "../work").resolve()
artifact.mkdir(parents=True, exist_ok=True)
base = Path(__file__).resolve().parents[1]

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH", "/usr/bin/chromium"),
                                headless=True, args=["--no-sandbox"])
    context = browser.new_context(viewport={"width": 1536, "height": 1000}, accept_downloads=True)
    page = context.new_page()
    failures = []
    page.on("pageerror", lambda error: failures.append(str(error)))
    page.on("dialog", lambda dialog: dialog.accept())
    page.goto(origin)
    expect(page.get_by_role("heading", name="Đăng nhập")).to_be_visible()
    page.screenshot(path=artifact / "login.png")
    page.get_by_label("Tên đăng nhập").fill("hien")
    page.get_by_label("Mật khẩu", exact=True).fill(password)
    page.get_by_role("button", name="Đăng nhập").click()
    expect(page.get_by_role("heading", name="Tổng quan mua sắm")).to_be_visible(timeout=30000)

    def load_workbook(kind, filename, count):
        page.goto(origin + "/#excel?kind=" + kind)
        expect(page.get_by_role("heading", name="Import / Export Excel")).to_be_visible()
        page.get_by_label("Tệp Excel").set_input_files(base / "database" / "import" / filename)
        page.get_by_role("button", name="Xem trước dữ liệu").click()
        expect(page.get_by_text(f"{count} hợp lệ · 0 có lỗi")).to_be_visible(timeout=120000)
        if kind == "orders":
            page.screenshot(path=artifact / "excel.png")
        page.get_by_role("button", name=f"Xác nhận nhập {count} dòng hợp lệ").click()
        expect(page.get_by_text(f"Đã xử lý {count} / {count} dòng hợp lệ.")).to_be_visible(timeout=120000)

    load_workbook("members", "Danh_sach_doi_soat_thanh_vien_T35.xlsx", 15)
    load_workbook("orders", "Du_lieu_Tuan_35_2026.xlsx", 205)
    response = context.request.get(origin + "/api/weekly?year=2026&week=35")
    assert response.ok and len(response.json()["items"]) >= 200, response.status
    page.goto(origin + "/#dashboard")
    expect(page.get_by_role("heading", name="Phân bố theo giai đoạn")).to_be_visible()
    page.wait_for_timeout(500)
    page.screenshot(path=artifact / "dashboard.png")
    page.goto(origin + "/#weekly?year=2026&week=35")
    expect(page.get_by_text("BC KQLCNCC - Thẩm định PCTT", exact=False).first).to_be_visible()
    with page.expect_download() as dl:
        page.get_by_role("link", name="Xuất Excel").click()
    downloaded = artifact / "browser_weekly.xlsx"
    dl.value.save_as(downloaded)
    page.screenshot(path=artifact / "weekly.png")
    page.goto(origin + "/#members")
    expect(page.get_by_role("heading", name="Danh mục thành viên")).to_be_visible()
    expect(page.get_by_text("Dương Nguyễn Huyền Trân", exact=True)).to_be_visible()
    page.screenshot(path=artifact / "members.png")
    page.set_viewport_size({"width": 390, "height": 844})
    page.goto(origin + "/#dashboard")
    expect(page.get_by_role("heading", name="Phân bố theo giai đoạn")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    page.get_by_role("button", name="Mở menu").click()
    expect(page.get_by_role("navigation", name="Menu chính")).to_be_visible()
    page.get_by_role("button", name="Đóng menu").last.click()
    page.screenshot(path=artifact / "mobile.png")
    assert not failures, failures
    print("Chromium: đăng nhập, 15 hồ sơ khóa, nhập 205 dòng, tuần 35, tải Excel và menu di động đạt.")
    browser.close()
