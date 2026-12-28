using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

namespace Yayavar
{
    /// <summary>The dhuni flame, drawn on a 32x32 grid: lit (fire) or banked (grey ash, one ember).</summary>
    internal static class FlameIcon
    {
        public static IntPtr CreateHandle(int size, bool lit)
        {
            using (Bitmap bitmap = Render(size, lit))
            {
                return bitmap.GetHicon();
            }
        }

        public static Bitmap Render(int size, bool lit)
        {
            Bitmap bitmap = new Bitmap(size, size, PixelFormat.Format32bppArgb);
            using (Graphics g = Graphics.FromImage(bitmap))
            using (GraphicsPath flame = Outline())
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.ScaleTransform(size / 32f, size / 32f);
                if (lit)
                {
                    using (Brush fire = Vertical(Rgb(0xFFCF5A), Rgb(0xF28A1F), Rgb(0xC8323A))) g.FillPath(fire, flame);
                    using (GraphicsPath core = Core())
                    using (Brush glow = Vertical(Rgb(0xFFF7DC), Rgb(0xFFF0B8), Rgb(0xFFC94D))) g.FillPath(glow, core);
                }
                else
                {
                    using (Brush ash = Vertical(Rgb(0x9AA1B2), Rgb(0x858C9E), Rgb(0x6B7285))) g.FillPath(ash, flame);
                    using (Brush ember = new SolidBrush(Rgb(0xE06A1C))) g.FillEllipse(ember, 10.5f, 20f, 11f, 9f);
                    using (Brush heart = new SolidBrush(Rgb(0xFFC65C))) g.FillEllipse(heart, 13.5f, 22.5f, 5f, 4f);
                }
            }
            return bitmap;
        }

        /// <summary>Writes a multi-size .ico of the lit flame, used as the exe icon.</summary>
        public static void SaveIco(string path)
        {
            int[] sizes = { 16, 20, 24, 32, 40, 48, 64, 256 };
            List<byte[]> images = new List<byte[]>();
            foreach (int size in sizes)
            {
                using (Bitmap bitmap = Render(size, true)) images.Add(size < 256 ? Dib(bitmap) : Png(bitmap));
            }
            using (BinaryWriter writer = new BinaryWriter(File.Create(path)))
            {
                writer.Write((short)0);
                writer.Write((short)1);
                writer.Write((short)sizes.Length);
                int offset = 6 + 16 * sizes.Length;
                for (int i = 0; i < sizes.Length; i++)
                {
                    writer.Write((byte)(sizes[i] % 256));
                    writer.Write((byte)(sizes[i] % 256));
                    writer.Write((short)0);
                    writer.Write((short)1);
                    writer.Write((short)32);
                    writer.Write(images[i].Length);
                    writer.Write(offset);
                    offset += images[i].Length;
                }
                foreach (byte[] image in images) writer.Write(image);
            }
        }

        private static GraphicsPath Outline()
        {
            GraphicsPath path = new GraphicsPath();
            path.AddBezier(17f, 0.5f, 18f, 7f, 27f, 11f, 27f, 20f);
            path.AddBezier(27f, 20f, 27f, 27f, 22f, 31.5f, 16f, 31.5f);
            path.AddBezier(16f, 31.5f, 10f, 31.5f, 5f, 27f, 5f, 20.5f);
            path.AddBezier(5f, 20.5f, 5f, 15f, 9.5f, 12.5f, 10f, 7.5f);
            path.AddBezier(10f, 7.5f, 12f, 10f, 13f, 12f, 14f, 13.5f);
            path.AddBezier(14f, 13.5f, 16.5f, 9f, 14.5f, 5f, 17f, 0.5f);
            path.CloseFigure();
            return path;
        }

        private static GraphicsPath Core()
        {
            GraphicsPath path = new GraphicsPath();
            path.AddBezier(16.5f, 15f, 18.5f, 19f, 22f, 20.5f, 22f, 24.5f);
            path.AddBezier(22f, 24.5f, 22f, 28f, 19f, 30f, 16f, 30f);
            path.AddBezier(16f, 30f, 13f, 30f, 10.5f, 28f, 10.5f, 25f);
            path.AddBezier(10.5f, 25f, 10.5f, 21f, 15f, 19.5f, 16.5f, 15f);
            path.CloseFigure();
            return path;
        }

        private static Brush Vertical(Color top, Color middle, Color bottom)
        {
            LinearGradientBrush brush = new LinearGradientBrush(new PointF(0, -1), new PointF(0, 33), top, bottom);
            ColorBlend blend = new ColorBlend();
            blend.Colors = new[] { top, top, middle, bottom, bottom };
            blend.Positions = new[] { 0f, 0.2f, 0.58f, 0.92f, 1f };
            brush.InterpolationColors = blend;
            return brush;
        }

        private static Color Rgb(int value)
        {
            return Color.FromArgb((value >> 16) & 0xFF, (value >> 8) & 0xFF, value & 0xFF);
        }

        private static byte[] Png(Bitmap bitmap)
        {
            using (MemoryStream stream = new MemoryStream())
            {
                bitmap.Save(stream, ImageFormat.Png);
                return stream.ToArray();
            }
        }

        // A 32-bit device-independent bitmap: header, bottom-up BGRA rows, then an empty 1-bit mask.
        private static byte[] Dib(Bitmap bitmap)
        {
            int size = bitmap.Width;
            BitmapData data = bitmap.LockBits(new Rectangle(0, 0, size, size), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
            byte[] row = new byte[size * 4];
            using (MemoryStream stream = new MemoryStream())
            using (BinaryWriter writer = new BinaryWriter(stream))
            {
                writer.Write(40);
                writer.Write(size);
                writer.Write(size * 2);
                writer.Write((short)1);
                writer.Write((short)32);
                writer.Write(new byte[24]);
                for (int y = size - 1; y >= 0; y--)
                {
                    Marshal.Copy(IntPtr.Add(data.Scan0, y * data.Stride), row, 0, row.Length);
                    writer.Write(row);
                }
                writer.Write(new byte[(size + 31) / 32 * 4 * size]);
                bitmap.UnlockBits(data);
                writer.Flush();
                return stream.ToArray();
            }
        }
    }
}
