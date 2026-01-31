"""
Database models and initialization for QR Ordering System
"""
from datetime import datetime
from sqlalchemy import create_engine, Column, Integer, String, Float, Boolean, DateTime, ForeignKey, Text
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker, relationship
import os

Base = declarative_base()

class MenuItem(Base):
    """Menu items available for ordering"""
    __tablename__ = 'menu_items'
    
    id = Column(Integer, primary_key=True)
    name_ar = Column(String(100), nullable=False)
    name_en = Column(String(100), nullable=False)
    category = Column(String(50), nullable=False)  # drinks, snacks, extras
    price = Column(Float, nullable=False)
    image_url = Column(String(200))
    available = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    synced = Column(Boolean, default=False)
    cloud_id = Column(String(50), nullable=True)
    
    def to_dict(self):
        return {
            'id': self.id,
            'name_ar': self.name_ar,
            'name_en': self.name_en,
            'category': self.category,
            'price': self.price,
            'image_url': self.image_url,
            'available': self.available,
            'synced': self.synced,
            'updated_at': self.updated_at.isoformat() if hasattr(self, 'updated_at') and self.updated_at else None
        }


class Order(Base):
    """Customer orders"""
    __tablename__ = 'orders'
    
    id = Column(Integer, primary_key=True)
    table_number = Column(String(20), nullable=False)
    status = Column(String(20), default='new')  # new, preparing, ready, completed
    total_price = Column(Float, default=0.0)
    notes = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    synced = Column(Boolean, default=False)
    cloud_id = Column(String(50), nullable=True)
    
    # Relationship
    items = relationship('OrderItem', back_populates='order', cascade='all, delete-orphan')
    
    def to_dict(self):
        return {
            'id': self.id,
            'table_number': self.table_number,
            'status': self.status,
            'total_price': self.total_price,
            'notes': self.notes,
            'items': [item.to_dict() for item in self.items],
            'created_at': self.created_at.isoformat(),
            'updated_at': self.updated_at.isoformat(),
            'synced': self.synced
        }


class OrderItem(Base):
    """Individual items in an order"""
    __tablename__ = 'order_items'
    
    id = Column(Integer, primary_key=True)
    order_id = Column(Integer, ForeignKey('orders.id'), nullable=False)
    menu_item_id = Column(Integer, ForeignKey('menu_items.id'), nullable=False)
    quantity = Column(Integer, nullable=False)
    price = Column(Float, nullable=False)
    
    # Relationships
    order = relationship('Order', back_populates='items')
    menu_item = relationship('MenuItem')
    
    def to_dict(self):
        return {
            'id': self.id,
            'menu_item': self.menu_item.to_dict() if self.menu_item else None,
            'quantity': self.quantity,
            'price': self.price
        }


class GamingDevice(Base):
    """Gaming devices available for booking"""
    __tablename__ = 'gaming_devices'
    
    id = Column(Integer, primary_key=True)
    name = Column(String(100), nullable=False)  # "PS5 - Station 1"
    device_type = Column(String(50), nullable=False)  # "PS5", "PS4", "Xbox", "PC"
    device_number = Column(Integer, nullable=False)  # 1, 2, 3...
    status = Column(String(20), default='available')  # available, occupied, maintenance
    current_session_end = Column(DateTime, nullable=True)
    price_per_hour = Column(Float, nullable=False)
    available = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    synced = Column(Boolean, default=False)
    cloud_id = Column(String(50), nullable=True)
    
    # Relationship
    bookings = relationship('Booking', back_populates='device')
    
    def to_dict(self):
        return {
            'id': self.id,
            'name': self.name,
            'device_type': self.device_type,
            'device_number': self.device_number,
            'status': self.status,
            'current_session_end': self.current_session_end.isoformat() if self.current_session_end else None,
            'price_per_hour': self.price_per_hour,
            'available': self.available,
            'created_at': self.created_at.isoformat(),
            'synced': self.synced
        }


class Booking(Base):
    """Gaming device bookings"""
    __tablename__ = 'bookings'
    
    id = Column(Integer, primary_key=True)
    booking_code = Column(String(6), unique=True, nullable=False)  # "G9K3"
    device_id = Column(Integer, ForeignKey('gaming_devices.id'), nullable=False)
    player_name = Column(String(100), nullable=True)
    table_number = Column(String(20), nullable=True)  # للربط مع الطلبات إن وجدت
    start_time = Column(DateTime, nullable=False)
    end_time = Column(DateTime, nullable=False)
    duration_minutes = Column(Integer, nullable=False)
    total_price = Column(Float, nullable=False)
    status = Column(String(20), default='pending')  # pending, active, completed, cancelled
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    synced = Column(Boolean, default=False)
    cloud_id = Column(String(50), nullable=True)
    
    # Relationship
    device = relationship('GamingDevice', back_populates='bookings')
    
    def to_dict(self):
        return {
            'id': self.id,
            'booking_code': self.booking_code,
            'device': self.device.to_dict() if self.device else None,
            'player_name': self.player_name,
            'table_number': self.table_number,
            'start_time': self.start_time.isoformat(),
            'end_time': self.end_time.isoformat(),
            'duration_minutes': self.duration_minutes,
            'total_price': self.total_price,
            'status': self.status,
            'created_at': self.created_at.isoformat(),
            'updated_at': self.updated_at.isoformat(),
            'synced': self.synced
        }



class Invoice(Base):
    """Financial Invoices"""
    __tablename__ = 'invoices'
    
    id = Column(Integer, primary_key=True)
    invoice_number = Column(String(50), unique=True, nullable=False)
    order_id = Column(Integer, ForeignKey('orders.id'), nullable=True)
    customer_name = Column(String(100), nullable=True)
    
    # Financials
    total_amount = Column(Float, default=0.0)
    tax_amount = Column(Float, default=0.0)
    discount_amount = Column(Float, default=0.0)
    final_amount = Column(Float, nullable=False)
    
    payment_method = Column(String(50), default='cash') # cash, card, transfer
    status = Column(String(20), default='paid') # paid, pending, cancelled
    
    # Snapshot of items (in case menu changes later)
    items_snapshot = Column(Text, nullable=True) # JSON string
    
    pdf_url = Column(String(200), nullable=True)
    
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    synced = Column(Boolean, default=False)
    cloud_id = Column(String(50), nullable=True)

    # Relationships
    order = relationship('Order')

    def to_dict(self):
        return {
            'id': self.id,
            'invoice_number': self.invoice_number,
            'order_id': self.order_id,
            'customer_name': self.customer_name,
            'total_amount': self.total_amount,
            'tax_amount': self.tax_amount,
            'discount_amount': self.discount_amount,
            'final_amount': self.final_amount,
            'payment_method': self.payment_method,
            'status': self.status,
            'pdf_url': self.pdf_url,
            'created_at': self.created_at.isoformat(),
            'synced': self.synced
        }


class SyncLog(Base):
    """Log of pending sync operations"""
    __tablename__ = 'sync_log'
    
    id = Column(Integer, primary_key=True)
    table_name = Column(String(50), nullable=False)
    record_id = Column(Integer, nullable=False)
    action = Column(String(20), nullable=False)  # create, update, delete
    status = Column(String(20), default='pending')  # pending, synced, error
    error_message = Column(Text, nullable=True)
    attempts = Column(Integer, default=0)
    last_attempt = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


# Database setup
DB_PATH = os.path.join(os.path.dirname(__file__), '..', 'database', 'orders.db')
os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)

engine = create_engine(f'sqlite:///{DB_PATH}', echo=False)
Session = sessionmaker(bind=engine)


def init_db():
    """Initialize database and create tables"""
    Base.metadata.create_all(engine)
    
    # Manual migration for existing databases missing new columns
    try:
        import sqlite3
        conn = sqlite3.connect(DB_PATH)
        cursor = conn.cursor()
        
        # List of columns to check/add
        migrations = [
            # MenuItem migrations
            ('menu_items', 'updated_at', 'DATETIME'),
            ('menu_items', 'synced', 'BOOLEAN DEFAULT 0'),
            ('menu_items', 'cloud_id', 'VARCHAR(50)'),
            # Order migrations
            ('orders', 'updated_at', 'DATETIME'),
            ('orders', 'synced', 'BOOLEAN DEFAULT 0'),
            ('orders', 'cloud_id', 'VARCHAR(50)'),
            # GamingDevice migrations
            ('gaming_devices', 'updated_at', 'DATETIME'),
            ('gaming_devices', 'synced', 'BOOLEAN DEFAULT 0'),
            ('gaming_devices', 'cloud_id', 'VARCHAR(50)'),
            ('gaming_devices', 'current_session_end', 'DATETIME'),
            # Booking migrations
            ('bookings', 'updated_at', 'DATETIME'),
            ('bookings', 'synced', 'BOOLEAN DEFAULT 0'),
            ('bookings', 'updated_at', 'DATETIME'),
            ('bookings', 'synced', 'BOOLEAN DEFAULT 0'),
            ('bookings', 'cloud_id', 'VARCHAR(50)'),
            # Invoice migrations
            ('invoices', 'items_snapshot', 'TEXT'),
            ('invoices', 'pdf_url', 'VARCHAR(200)')
        ]
        
        for table, column, col_type in migrations:
            try:
                cursor.execute(f"ALTER TABLE {table} ADD COLUMN {column} {col_type}")
                print(f"✅ Added missing column {column} to {table}")
            except sqlite3.OperationalError:
                pass # Already exists
        
        conn.commit()
        conn.close()
    except Exception as e:
        print(f"⚠️ Database migration warning: {e}")

    print(f"✅ Database initialized at {DB_PATH}")
    
    # Add sample menu items if database is empty
    session = Session()
    if session.query(MenuItem).count() == 0:
        sample_items = [
            # Drinks
            MenuItem(name_ar='قهوة عربية', name_en='Arabic Coffee', category='drinks', price=15.0, image_url='/assets/images/arabic-coffee.jpg'),
            MenuItem(name_ar='قهوة تركية', name_en='Turkish Coffee', category='drinks', price=12.0, image_url='/assets/images/turkish-coffee.jpg'),
            MenuItem(name_ar='كابتشينو', name_en='Cappuccino', category='drinks', price=18.0, image_url='/assets/images/cappuccino.jpg'),
            MenuItem(name_ar='لاتيه', name_en='Latte', category='drinks', price=18.0, image_url='/assets/images/latte.jpg'),
            MenuItem(name_ar='موكا', name_en='Mocha', category='drinks', price=20.0, image_url='/assets/images/mocha.jpg'),
            MenuItem(name_ar='شاي أخضر', name_en='Green Tea', category='drinks', price=10.0, image_url='/assets/images/green-tea.jpg'),
            MenuItem(name_ar='عصير برتقال طازج', name_en='Fresh Orange Juice', category='drinks', price=15.0, image_url='/assets/images/orange-juice.jpg'),
            MenuItem(name_ar='ماء', name_en='Water', category='drinks', price=5.0, image_url='/assets/images/water.jpg'),
            MenuItem(name_ar='مشروب طاقة', name_en='Energy Drink', category='drinks', price=12.0, image_url='/assets/images/energy-drink.jpg'),
            
            # Snacks
            MenuItem(name_ar='بطاطس مقلية', name_en='French Fries', category='snacks', price=15.0, image_url='/assets/images/fries.jpg'),
            MenuItem(name_ar='ناتشوز بالجبنة', name_en='Nachos with Cheese', category='snacks', price=25.0, image_url='/assets/images/nachos.jpg'),
            MenuItem(name_ar='أصابع الموزاريلا', name_en='Mozzarella Sticks', category='snacks', price=22.0, image_url='/assets/images/mozzarella-sticks.jpg'),
            MenuItem(name_ar='أجنحة دجاج', name_en='Chicken Wings', category='snacks', price=30.0, image_url='/assets/images/wings.jpg'),
            MenuItem(name_ar='بيتزا صغيرة', name_en='Mini Pizza', category='snacks', price=28.0, image_url='/assets/images/mini-pizza.jpg'),
            MenuItem(name_ar='برجر', name_en='Burger', category='snacks', price=35.0, image_url='/assets/images/burger.jpg'),
            MenuItem(name_ar='فشار', name_en='Popcorn', category='snacks', price=10.0, image_url='/assets/images/popcorn.jpg'),
            MenuItem(name_ar='شيبس', name_en='Chips', category='snacks', price=8.0, image_url='/assets/images/chips.jpg'),
            
            # Extras
            MenuItem(name_ar='صوص إضافي', name_en='Extra Sauce', category='extras', price=3.0, image_url='/assets/images/sauce.jpg'),
            MenuItem(name_ar='جبنة إضافية', name_en='Extra Cheese', category='extras', price=5.0, image_url='/assets/images/cheese.jpg'),
            MenuItem(name_ar='مناديل', name_en='Napkins', category='extras', price=0.0, image_url='/assets/images/napkins.jpg'),
        ]
        session.add_all(sample_items)
        session.commit()
        print(f"✅ Added {len(sample_items)} sample menu items")
    
    # Add sample gaming devices if database is empty
    if session.query(GamingDevice).count() == 0:
        sample_devices = [
            # PlayStation 5
            GamingDevice(name='PS5 - محطة 1', device_type='PS5', device_number=1, price_per_hour=30.0),
            GamingDevice(name='PS5 - محطة 2', device_type='PS5', device_number=2, price_per_hour=30.0),
            GamingDevice(name='PS5 - محطة 3', device_type='PS5', device_number=3, price_per_hour=30.0),
            
            # PlayStation 4
            GamingDevice(name='PS4 - محطة 1', device_type='PS4', device_number=1, price_per_hour=20.0),
            GamingDevice(name='PS4 - محطة 2', device_type='PS4', device_number=2, price_per_hour=20.0),
            
            # Xbox Series X
            GamingDevice(name='Xbox - محطة 1', device_type='Xbox', device_number=1, price_per_hour=25.0),
            GamingDevice(name='Xbox - محطة 2', device_type='Xbox', device_number=2, price_per_hour=25.0),
            
            # Gaming PC
            GamingDevice(name='PC - محطة 1', device_type='PC', device_number=1, price_per_hour=35.0),
            GamingDevice(name='PC - محطة 2', device_type='PC', device_number=2, price_per_hour=35.0),
            GamingDevice(name='PC - محطة 3', device_type='PC', device_number=3, price_per_hour=35.0),
        ]
        session.add_all(sample_devices)
        session.commit()
        print(f"✅ Added {len(sample_devices)} gaming devices")
    
    session.close()


if __name__ == '__main__':
    init_db()
