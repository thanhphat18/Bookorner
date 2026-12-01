use std::{error::Error, fs::File, io::BufReader};

use image::{
    DynamicImage, ImageDecoder, ImageReader, Limits, codecs::jpeg::JpegEncoder,
    imageops::FilterType,
};
use sha2::{Digest, Sha256};

pub(crate) type CoverError = Box<dyn Error + Send + Sync>;

pub(crate) struct ProcessedCover {
    pub(crate) filename: String,
    pub(crate) full: Vec<u8>,
    pub(crate) thumbnail: Vec<u8>,
}

pub(crate) trait ImageProcessor {
    fn process(&self, source: File) -> Result<ProcessedCover, CoverError>;
}

#[derive(Clone, Copy)]
pub(crate) struct JpegImageProcessor;

impl ImageProcessor for JpegImageProcessor {
    fn process(&self, source: File) -> Result<ProcessedCover, CoverError> {
        let mut reader = ImageReader::new(BufReader::new(source)).with_guessed_format()?;
        let mut limits = Limits::default();
        limits.max_image_width = Some(20_000);
        limits.max_image_height = Some(20_000);
        limits.max_alloc = Some(256 * 1024 * 1024);
        reader.limits(limits);
        let mut decoder = reader.into_decoder()?;
        let orientation = decoder.orientation()?;
        let (width, height) = decoder.dimensions();
        if u64::from(width) * u64::from(height) > 64_000_000 {
            return Err("The image is too large.".into());
        }
        let mut image = DynamicImage::from_decoder(decoder)?;
        image.apply_orientation(orientation);

        let image = resize_width(image, 600);
        let full = encode_jpeg(&image)?;
        let thumbnail = encode_jpeg(&resize_width(image, 200))?;
        Ok(ProcessedCover {
            filename: format!("{}-{}.jpg", content_hash(&full), content_hash(&thumbnail)),
            full,
            thumbnail,
        })
    }
}

pub(super) fn content_hash(bytes: &[u8]) -> String {
    hex::encode(&Sha256::digest(bytes)[..16])
}

fn resize_width(image: DynamicImage, max_width: u32) -> DynamicImage {
    if image.width() <= max_width {
        return image;
    }
    let height = (u64::from(image.height()) * u64::from(max_width))
        .div_ceil(u64::from(image.width())) as u32;
    image.resize_exact(max_width, height.max(1), FilterType::Lanczos3)
}

fn encode_jpeg(image: &DynamicImage) -> image::ImageResult<Vec<u8>> {
    let pixels = if image.color().has_alpha() {
        let rgba = image.to_rgba8();
        image::RgbImage::from_fn(rgba.width(), rgba.height(), |x, y| {
            let [r, g, b, a] = rgba.get_pixel(x, y).0;
            let alpha = u16::from(a);
            image::Rgb([r, g, b].map(|channel| {
                ((u16::from(channel) * alpha + 255 * (255 - alpha) + 127) / 255) as u8
            }))
        })
    } else {
        image.to_rgb8()
    };
    let mut bytes = Vec::new();
    JpegEncoder::new_with_quality(&mut bytes, 80).encode_image(&pixels)?;
    Ok(bytes)
}
