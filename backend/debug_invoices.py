from backend.database import Session, Invoice, Order
session = Session()
invoices = session.query(Invoice).all()
print(f"Total Invoices: {len(invoices)}")
for inv in invoices:
    print(f"ID: {inv.id}, Num: {inv.invoice_number}, Amount: {inv.total_amount}, Date: {inv.created_at}")
session.close()
