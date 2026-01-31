import os
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer, Image
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.units import cm
import arabic_reshaper
from bidi.algorithm import get_display
from datetime import datetime
import qrcode
from io import BytesIO

class InvoiceGenerator:
    def __init__(self, output_dir='static/invoices'):
        self.output_dir = output_dir
        os.makedirs(self.output_dir, exist_ok=True)
        
        # Company Information
        self.company_name = "Top Game Lounge"
        self.company_name_ar = "توب جيم - صالة الألعاب"
        self.company_address = "ليبيا - طرابلس"
        self.company_phone = "+218 91 234 5678"
        self.tax_id = "LY-TAX-2024-001"
        
        # Register Arabic Font
        try:
            # Try common paths for Arial or other Arabic-supporting fonts
            font_paths = [
                "C:/Windows/Fonts/arial.ttf",
                "C:/Windows/Fonts/segoeui.ttf",
                "C:/Windows/Fonts/tahoma.ttf",
                "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", # Linux fallback
            ]
            
            font_loaded = False
            for font_path in font_paths:
                if os.path.exists(font_path):
                    try:
                        pdfmetrics.registerFont(TTFont('Arabic', font_path))
                        font_loaded = True
                        print(f"✅ Loaded font from: {font_path}")
                        break
                    except Exception:
                        continue
            
            if not font_loaded:
                print("⚠️ No Arabic-supporting font found. Text might not render correctly.")
                
        except Exception as e:
            print(f"❌ Error loading Arabic font: {e}")

    def _reshape_text(self, text):
        """Reshape Arabic text for proper display"""
        try:
            reshaped_text = arabic_reshaper.reshape(str(text))
            bidi_text = get_display(reshaped_text)
            return bidi_text
        except:
            return str(text)

    def _generate_qr_code(self, invoice_number):
        """Generate QR code for invoice"""
        qr = qrcode.QRCode(
            version=1,
            error_correction=qrcode.constants.ERROR_CORRECT_L,
            box_size=10,
            border=2,
        )
        
        # QR data: invoice number and basic info
        qr_data = f"Invoice: {invoice_number}\nCompany: {self.company_name}\nTax ID: {self.tax_id}"
        qr.add_data(qr_data)
        qr.make(fit=True)
        
        img = qr.make_image(fill_color="black", back_color="white")
        
        # Save to BytesIO
        buffer = BytesIO()
        img.save(buffer, format='PNG')
        buffer.seek(0)
        
        return buffer

    def generate(self, invoice_data):
        """
        Generate PDF invoice with all features - Optimized for Thermal Printer (80mm)
        """
        filename = f"{invoice_data['invoice_number']}.pdf"
        filepath = os.path.join(self.output_dir, filename)
        
        # Thermal Printer Settings (80mm width)
        page_width = 8 * cm
        # Auto-height simulation (fixing to 30cm to allow plenty of space, thermal cutters handle the rest)
        page_height = 30 * cm
        
        doc = SimpleDocTemplate(
            filepath, 
            pagesize=(page_width, page_height),
            rightMargin=0.1*cm, 
            leftMargin=0.1*cm, 
            topMargin=0.2*cm, 
            bottomMargin=0.2*cm
        )
        elements = []
        
        styles = getSampleStyleSheet()
        
        # Custom Styles
        style_center = ParagraphStyle(
            'ArabicCenter',
            parent=styles['Normal'],
            fontName='Arabic' if 'Arabic' in pdfmetrics.getRegisteredFontNames() else 'Helvetica',
            fontSize=10,
            leading=12,
            alignment=1,  # Center
        )
        
        style_center_bold = ParagraphStyle(
            'ArabicCenterBold',
            parent=style_center,
            fontSize=12,
            leading=14,
        )

        style_right = ParagraphStyle(
            'ArabicRight',
            parent=styles['Normal'],
            fontName='Arabic' if 'Arabic' in pdfmetrics.getRegisteredFontNames() else 'Helvetica',
            fontSize=9,
            leading=11,
            alignment=2,  # Right
        )
        
        # Helper to draw a horizontal line
        def draw_line(dashed=False):
            line_data = [['']]
            t_line = Table(line_data, colWidths=[7.4*cm], rowHeights=[1.5])
            style = [
                ('LINEBELOW', (0, 0), (-1, -1), 1, colors.black),
                ('TOPPADDING', (0, 0), (-1, -1), 0),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 2),
            ]
            if dashed:
                # Dashed line simulation not fully improved in basic Table but we can use thin light line or dots
                # For basic PDF, we'll stick to solid or use "--------------------------------" text
                return Paragraph("----------------------------------------------------------------", style_center)
            
            t_line.setStyle(TableStyle(style))
            return t_line

        # ==================== HEADER ====================
        logo_path = os.path.join(os.path.dirname(__file__), '..', '..', 'frontend', 'assets', 'logo.jpg')
        if os.path.exists(logo_path):
            logo = Image(logo_path, width=2.2*cm, height=2.2*cm)
            elements.append(Table([[logo]], colWidths=[7.4*cm], style=[('ALIGN', (0,0), (-1,-1), 'CENTER')]))
        
        elements.append(Spacer(1, 2))
        elements.append(Paragraph(self._reshape_text(self.company_name_ar), style_center_bold))
        elements.append(Spacer(1, 2))
        elements.append(Paragraph(self._reshape_text(f"{self.company_address} | {self.company_phone}"), style_center))
        elements.append(Spacer(1, 4))
        
        elements.append(draw_line(dashed=True))
        elements.append(Spacer(1, 4))
        
        # ==================== INVOICE DETAILS ====================
        # Two columns for Date and Time
        date_str = datetime.now().strftime('%Y-%m-%d')
        time_str = datetime.now().strftime('%H:%M')
        
        elements.append(Paragraph(self._reshape_text(f"فاتورة: #{invoice_data['invoice_number']}"), style_center_bold))
        elements.append(Spacer(1, 2))
        elements.append(Paragraph(self._reshape_text(f"التاريخ: {date_str}  |  الوقت: {time_str}"), style_center))
        elements.append(Paragraph(self._reshape_text(f"العميل: {invoice_data.get('customer_name', 'عميل')}"), style_center))
        
        elements.append(Spacer(1, 4))
        elements.append(draw_line(dashed=False))
        
        # ==================== ITEMS TABLE ====================
        # Columns: Total | Qty | Name
        # Widths: 1.8cm | 0.8cm | 4.8cm = 7.4cm
        
        headers = [
            Paragraph(self._reshape_text('المجموع'), style_center),
            Paragraph(self._reshape_text('عدد'), style_center),
            Paragraph(self._reshape_text('الصنف'), style_center),
        ]
        
        data = [headers]
        
        for item in invoice_data['items']:
            item_name = Paragraph(self._reshape_text(item['name']), style_right)
            data.append([
                f"{item['price'] * item['quantity']:.1f}",
                str(item['quantity']),
                item_name
            ])
            
        t_items = Table(data, colWidths=[2.0*cm, 1.0*cm, 4.4*cm])
        t_items.setStyle(TableStyle([
            ('ALIGN', (0, 0), (1, -1), 'CENTER'), # Center price and qty
            ('ALIGN', (2, 0), (2, -1), 'RIGHT'),  # Right align name
            ('VALIGN', (0, 0), (-1, -1), 'TOP'),
            ('FONTNAME', (0, 0), (-1, -1), 'Arabic' if 'Arabic' in pdfmetrics.getRegisteredFontNames() else 'Helvetica'),
            ('FONTSIZE', (0, 0), (-1, -1), 9),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 6),
            ('TOPPADDING', (0, 0), (-1, -1), 6),
            ('LINEBELOW', (0, 0), (-1, 0), 0.5, colors.black), # Header line
        ]))
        
        elements.append(t_items)
        elements.append(Spacer(1, 4))
        elements.append(draw_line(dashed=False))
        elements.append(Spacer(1, 4))
        
        # ==================== TOTALS ====================
        # Simple 2-column layout for totals
        
        def add_total_row(label, value, is_bold=False):
            style_label = style_right
            style_value = ParagraphStyle('Value', parent=styles['Normal'], fontSize=9, alignment=0) # Left
            
            if is_bold:
                style_label = ParagraphStyle('LabelBold', parent=style_right, fontSize=11, fontName='Arabic') # Bold handled by font if avail, using size
                style_value = ParagraphStyle('ValueBold', parent=styles['Normal'], fontSize=12, alignment=0, fontName='Helvetica-Bold')

            return [
                Paragraph(value, style_value),
                Paragraph(self._reshape_text(label), style_label)
            ]
            
        totals_data = []
        
        # Tax/Discount/Subtotal (only if relevant)
        if invoice_data.get('tax_amount', 0) > 0 or invoice_data.get('discount_amount', 0) > 0:
             totals_data.append(add_total_row("المجموع", f"{invoice_data['total_amount']:.2f}"))
        
        if invoice_data.get('tax_amount', 0) > 0:
            totals_data.append(add_total_row("الضريبة", f"{invoice_data.get('tax_amount', 0):.2f}"))
            
        if invoice_data.get('discount_amount', 0) > 0:
            totals_data.append(add_total_row("الخصم", f"{invoice_data.get('discount_amount', 0):.2f}"))
            
        # Final Total
        formatted_total = f"{invoice_data.get('final_amount', invoice_data['total_amount']):.2f} LYD"
        totals_data.append(add_total_row("الإجمالي النهائي", formatted_total, is_bold=True))
        
        t_totals = Table(totals_data, colWidths=[3.0*cm, 4.4*cm])
        t_totals.setStyle(TableStyle([
            ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
            ('TOPPADDING', (0, 0), (-1, -1), 2),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 2),
        ]))
        
        elements.append(t_totals)
        
        elements.append(Spacer(1, 6))
        
        # Payment Method Badge (Text)
        payment_method_ar = self._get_payment_method_ar(invoice_data.get('payment_method', 'cash'))
        elements.append(Paragraph(self._reshape_text(f"-- {payment_method_ar} --"), style_center))
        
        elements.append(Spacer(1, 6))
        elements.append(draw_line(dashed=True))
        elements.append(Spacer(1, 6))
        
        # ==================== QR CODE ====================
        qr_buffer = self._generate_qr_code(invoice_data['invoice_number'])
        qr_img = Image(qr_buffer, width=2.5*cm, height=2.5*cm)
        elements.append(Table([[qr_img]], colWidths=[7.4*cm], style=[('ALIGN', (0,0), (-1,-1), 'CENTER')]))
        
        elements.append(Spacer(1, 4))
        elements.append(Paragraph(self._reshape_text("شكراً لزيارتكم"), style_center))
        elements.append(Paragraph(self._reshape_text("Top Game Lounge"), style_center))
        
        try:
            doc.build(elements)
        except Exception as e:
            print(f"Error building PDF: {e}")
            # Fallback simple build if error
            doc.build([Paragraph("Error generating invoice", styles['Normal'])])
            
        return filepath

    def _get_payment_method_ar(self, method):
        """Convert payment method to Arabic"""
        methods = {
            'cash': 'نقداً',
            'card': 'بطاقة',
            'transfer': 'تحويل'
        }
        return methods.get(method, 'نقداً')
