import React from "react";
import Image from "next/image";

export interface BrandLogoProps {
  className?: string;
}

interface BrandLogoAssetProps extends BrandLogoProps {
  src: string;
  alt: string;
}

function BrandImageLogo({ src, alt, className = "w-full h-full object-contain" }: BrandLogoAssetProps) {
  return (
    <Image
      src={src}
      alt={alt}
      width={160}
      height={100}
      unoptimized
      loading="eager"
      className={className}
    />
  );
}

export function MarutiSuzukiLogo({ className }: BrandLogoProps) {
  return <BrandImageLogo src="/brands/suzuki.png" alt="Maruti Suzuki official logo" className={className} />;
}

export function HyundaiLogo({ className }: BrandLogoProps) {
  return <BrandImageLogo src="/brands/hyundai.png" alt="Hyundai official logo" className={className} />;
}

export function TataLogo({ className }: BrandLogoProps) {
  return <BrandImageLogo src="/brands/tata.png" alt="Tata Motors official logo" className={className} />;
}

export function MahindraLogo({ className }: BrandLogoProps) {
  return <BrandImageLogo src="/brands/mahindra.png" alt="Mahindra official logo" className={className} />;
}

export function KiaLogo({ className }: BrandLogoProps) {
  return <BrandImageLogo src="/brands/kia.png" alt="Kia official logo" className={className} />;
}

export function ToyotaLogo({ className }: BrandLogoProps) {
  return <BrandImageLogo src="/brands/toyota.png" alt="Toyota official logo" className={className} />;
}

export function HondaLogo({ className }: BrandLogoProps) {
  return <BrandImageLogo src="/brands/honda.png" alt="Honda official logo" className={className} />;
}

export function RenaultLogo({ className }: BrandLogoProps) {
  return <BrandImageLogo src="/brands/renault.png" alt="Renault official logo" className={className} />;
}

export function VolkswagenLogo({ className }: BrandLogoProps) {
  return <BrandImageLogo src="/brands/volkswagen.png" alt="Volkswagen official logo" className={className} />;
}

export function FordLogo({ className }: BrandLogoProps) {
  return <BrandImageLogo src="/brands/ford.png" alt="Ford official logo" className={className} />;
}

export function getBrandLogoComponent(slug: string): React.ComponentType<BrandLogoProps> {
  const s = slug.toLowerCase().trim();
  if (s.includes("maruti") || s.includes("suzuki")) return MarutiSuzukiLogo;
  if (s.includes("hyundai")) return HyundaiLogo;
  if (s.includes("tata")) return TataLogo;
  if (s.includes("mahindra")) return MahindraLogo;
  if (s.includes("kia")) return KiaLogo;
  if (s.includes("toyota")) return ToyotaLogo;
  if (s.includes("honda")) return HondaLogo;
  if (s.includes("renault")) return RenaultLogo;
  if (s.includes("volkswagen") || s.includes("vw")) return VolkswagenLogo;
  if (s.includes("ford")) return FordLogo;
  return MarutiSuzukiLogo;
}
