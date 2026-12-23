"""Chuyển bảng PDF Tuần 35 đã cung cấp sang các sổ nhập và đối soát."""
import argparse
import collections
import datetime as dt
import re
import unicodedata
from pathlib import Path

import fitz
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

COLUMNS = [
    "Mã KT", "Số YCMS/DV", "Người thực hiện", "KH/PS", "Số ĐH thực hiện",
    "Tên ĐH thực hiện", "Số phần", "Tên phần", "Giai đoạn thực tế", "Báo cáo tuần",
    "Số HĐ", "Ngày ký HĐ", "Thời gian giao hàng theo HĐ",
]
ORDERS = [
    "ID cập nhật", *COLUMNS[:9], "Ghi chú", "Mã dòng nguồn", "Năm báo cáo", "Tuần báo cáo",
    *COLUMNS[9:], "Mã NCC", "Giá trị hợp đồng (VNĐ)", "Ngày dự kiến giao", "Ngày giao thực tế",
    "Nghiệm thu", "Thanh toán", "Mã loại đơn hàng", "Mã loại vật tư",
]
MEMBERS = ["ID cập nhật", "Username", "Họ và tên", "Email", "Phòng/Ban", "Chức vụ",
           "Số điện thoại", "Vai trò", "Hoạt động", "Quyền gửi Outlook"]
BOUNDS = [19, 67.2, 116.7, 198.1, 232.3, 289.8, 424.0, 485.2, 618.9, 723.6, 849.7, 968.2, 1027.0, 1171.0]


def horizontal_rules(page):
    borders = set()
    for drawing in page.get_drawings():
        for item in drawing["items"]:
            if item[0] == "l":
                a, b = item[1:]
                if abs(a.y - b.y) < 0.2 and b.x - a.x > 1100:
                    borders.add(round(a.y, 1))
            elif item[0] == "re" and item[1].height < 2 and item[1].width > 1100:
                borders.add(round(item[1].y0, 1))
    return sorted(borders)


def extract(path):
    data = []
    with fitz.open(path) as document:
        for page in document:
            words = page.get_text("words")
            borders = horizontal_rules(page)
            for idx, (top, bottom) in enumerate(zip(borders[1:], borders[2:]), start=1):
                cells = []
                for x0, x1 in zip(BOUNDS, BOUNDS[1:]):
                    cell = [w for w in words if x0 <= (w[0] + w[2]) / 2 < x1 and top <= (w[1] + w[3]) / 2 < bottom]
                    lines = []
                    for word in sorted(cell, key=lambda w: (w[1], w[0])):
                        if not lines or abs(lines[-1][0] - word[1]) > 2:
                            lines.append((word[1], []))
                        lines[-1][1].append(word)
                    text = " ".join(" ".join(w[4] for w in sorted(line, key=lambda w: w[0])) for _, line in lines)
                    cells.append(unicodedata.normalize("NFC", text))
                if any(cells):
                    if not cells[8]:
                        raise ValueError(f"Trang {page.number + 1} dòng {idx} không đọc được giai đoạn.")
                    data.append((f"T35-2026-P{page.number + 1:02d}-R{idx:02d}", cells))
    return data


def sheet(book, title, headers, data):
    ws = book.create_sheet(title)
    ws.append(headers)
    for row in data:
        ws.append(row)
        for cell in ws[ws.max_row]:
            cell.alignment = Alignment(vertical="top", wrap_text=True)
            if isinstance(cell.value, str):
                cell.data_type = "s"
            if isinstance(cell.value, dt.date):
                cell.number_format = "DD/MM/YYYY"
    for i, header in enumerate(headers, 1):
        ws.column_dimensions[get_column_letter(i)].width = 60 if ("Tên ĐH" in header or "tình hình" in header.lower()
                                                                  or "Thời gian" in header or "Hướng dẫn" in header) else 34 if ("Ghi chú" in header or "Nguồn" in header or "Báo cáo" in header) else max(14, min(28, len(header) + 4))
    for cell in ws[1]:
        cell.fill = PatternFill("solid", fgColor="123B65")
        cell.font = Font(name="Calibri", color="FFFFFF", bold=True)
        cell.alignment = Alignment(wrap_text=True, vertical="center")
    ws.row_dimensions[1].height = 30
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = ws.dimensions
    return ws


def book():
    wb = Workbook()
    wb.remove(wb.active)
    return wb


def slug(name):
    decomposed = unicodedata.normalize("NFD", name.lower().replace("đ", "d"))
    return ".".join(re.findall(r"[a-z0-9]+", "".join(c for c in decomposed if not unicodedata.combining(c))))


def output(path, folder):
    records = extract(path)
    if not records:
        raise ValueError("Không xác định được hàng dữ liệu trong PDF nguồn.")
    folder.mkdir(parents=True, exist_ok=True)
    names = collections.Counter(c[2] for _, c in records)
    candidates = book()
    sheet(candidates, "Thành viên", MEMBERS + ["Dòng nguồn (tham chiếu)"],
          [[None, slug(name), name, None, None, None, None, "USER", 0, 0, count] for name, count in sorted(names.items())])
    sheet(candidates, "Hướng dẫn", ["Hướng dẫn"], [
        ["Danh sách 15 ứng viên rút từ PDF, không phải danh sách tài khoản đã duyệt."],
        ["Giữ nguyên tên tiếng Việt. Username là đề xuất và có thể đổi trước khi nhập."],
        ["Đặt Hoạt động = 1 cho 10 người được duyệt. Giữ 0 cho chủ dữ liệu lịch sử nếu cần bảo toàn quy thuộc."],
        ["Xác nhận từng dòng trước khi tạo. Mỗi USER được cấp mật khẩu tạm thời riêng tại thời điểm nhập."],
        ["Nếu một tên là Admin hien, Admin có thể sửa tên hồ sơ để khớp PDF và xóa dòng ứng viên tương ứng."],
    ])
    candidates.save(folder / "Danh_sach_doi_soat_thanh_vien_T35.xlsx")

    normalized, review, raw = [], [], []
    for ref, cells in records:
        raw.append([ref, *cells])
        tech, req, owner, plan, order, title, part, part_title, stage, progress, contract, signed, terms = cells
        code = int(stage.split(".")[0])
        note = ""
        if code not in (1, 2, 3, 4, 5, 6, 7, 10):
            review.append([ref, order, "Giai đoạn ngoài quy trình", stage, progress, contract, signed, terms])
            continue
        try:
            day = dt.datetime.strptime(signed, "%d/%m/%Y").date() if signed else None
        except ValueError:
            day = None
        if contract and ((signed and day is None) or len(re.findall(r"\b\d+(?:[.]\d+)?/20\d{2}", contract)) > 1):
            review.append([ref, order, "Nhiều hợp đồng hoặc ngày ký trong cùng ô", stage, progress, contract, signed, terms])
            note = f"Nguồn PDF - số HĐ: {contract}\nNgày ký: {signed}\nĐiều khoản: {terms}"
            contract, day = "", None
        if not plan:
            review.append([ref, order, "KH/PS để trống trong PDF", stage, progress, contract, signed, terms])
        if not contract and terms and not note:
            note = f"Điều khoản giao hàng từ PDF: {terms}"
        clean_number = re.sub(r"\s*-\s*", "-", contract).strip() or None
        normalized.append([None, tech, req, owner, plan, order, title, part, part_title, code, note, ref, 2026, 35,
                           progress, clean_number, day, terms, None, None, None, None, None, None, None, None])
    workbook = book()
    sheet(workbook, "Đơn hàng", ORDERS, normalized)
    sheet(workbook, "Đối soát", ["Mã dòng nguồn", "Số ĐH", "Cần xác minh", "Giai đoạn gốc", "Báo cáo nguồn",
                                "Số hợp đồng nguồn", "Ngày ký nguồn", "Điều khoản nguồn"], review)
    sheet(workbook, "Nguồn PDF", ["Mã dòng nguồn", *COLUMNS], raw)
    sheet(workbook, "Hướng dẫn", ["Hướng dẫn"], [
        [f"{len(records)} dòng nguồn; {len(normalized)} dòng chuẩn bị nhập; {len(names)} người thực hiện."],
        ["Nhập danh sách thành viên đã duyệt trước. Sau đó nhập sheet Đơn hàng ở chế độ Thêm mới và bỏ qua dòng trùng."],
        ["Mã dòng nguồn giữ nguyên để nhập lại không nhân bản. Xem tab Đối soát trước khi phê duyệt."],
        ["Một dòng giai đoạn 11 giữ trong đối soát và nguồn PDF. Chọn giai đoạn hợp lệ hoặc liên kết đơn thay thế theo nghiệp vụ rồi mới nhập."],
        ["Tách hợp đồng nhiều số tại chi tiết đơn hàng sau khi đối chiếu. Khoản tiền, NCC, ngày giao chưa có được giữ trống."],
        ["Mỗi dòng có giai đoạn riêng. Số ĐH thực hiện trùng được gom cùng mã đơn, vẫn giữ các dòng/phần."],
    ])
    workbook.save(folder / "Du_lieu_Tuan_35_2026.xlsx")

    for name, tab, headers in [("Mau_nhap_don_hang.xlsx", "Đơn hàng", ORDERS),
                               ("Mau_nhap_thanh_vien.xlsx", "Thành viên", MEMBERS),
                               ("Mau_bao_cao_tuan.xlsx", "Báo cáo tuần", [*COLUMNS, "Vướng mắc", "Nguyên nhân chậm",
                                                                         "Kế hoạch xử lý", "Dự kiến hoàn thành", "Phiên bản"])]:
        model = book()
        sheet(model, tab, headers, [])
        sheet(model, "Hướng dẫn", ["Hướng dẫn"], [
            ["Điền dữ liệu bên dưới hàng tiêu đề."],
            ["Khi nhập đơn hoặc thành viên mới, để trống ID. Khi cập nhật, lấy ID từ file do hệ thống xuất."],
            ["Dùng định dạng văn bản cho mã cần giữ số 0 đầu. Ngày dùng định dạng ngày Excel hoặc YYYY-MM-DD."],
        ])
        model.save(folder / name)
    print(f"Dòng nguồn: {len(records)}. Dòng chuẩn hóa: {len(normalized)}. Ứng viên: {len(names)}. Mục đối soát: {len(review)}.")
    print(collections.Counter(c[8] for _, c in records))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path)
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    output(args.pdf, args.folder)
