from PIL import Image
import os

img_path = r"c:\Users\MOATASEM\Desktop\Top game\frontend\assets\logo.jpg"
ico_path = r"c:\Users\MOATASEM\Desktop\Top game\favicon.ico"

try:
    img = Image.open(img_path)
    img.save(ico_path, format='ICO', sizes=[(256, 256)])
    print(f"Successfully created {ico_path}")
except Exception as e:
    print(f"Error: {e}")
