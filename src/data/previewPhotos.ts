import { kashmirPhotoGallery } from './kashmirPhotoGallery.ts'

export const catalogPhotos = {
  lake: '/images/destinations/srinagar-preview.webp',
  valley: '/images/destinations/doodhpathri-preview.webp',
  mountain: '/images/destinations/gulmarg-preview.webp',
  snow: '/images/destinations/sonamarg-preview.webp',
  meadow: '/images/destinations/pahalgam-preview.webp',
}

export const previewPhotos = {
  lake: { place: 'srinagar', image: catalogPhotos.lake, source: 'https://images.unsplash.com/photo-1501785888041-af3ef285b470' },
  valley: { place: 'doodhpathri', image: catalogPhotos.valley, source: 'https://images.unsplash.com/photo-1519681393784-d120267933ba' },
  mountain: { place: 'gulmarg', image: catalogPhotos.mountain, source: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b' },
  snow: { place: 'sonamarg', image: catalogPhotos.snow, source: 'https://images.unsplash.com/photo-1517299321609-52687d1bc55a' },
  meadow: { place: 'pahalgam', image: catalogPhotos.meadow, source: 'https://images.unsplash.com/photo-1472396961693-142e6e269027' },
}

export const providedDestinationPhotos = {
  homeHero: '/images/destinations/homepage-background.jpg',
  pahalgam: kashmirPhotoGallery.valleyRiver.image,
  gulmarg: kashmirPhotoGallery.snowLodge.image,
  gurez: kashmirPhotoGallery.snowyVillage.image,
  sonamarg: kashmirPhotoGallery.snowyPeaks.image,
  yusmarg: '/images/destinations/homepage-background.jpg',
  doodhpathri: kashmirPhotoGallery.meadow.image,
  greatLakesTrek: kashmirPhotoGallery.snowyPeaks.image,
}